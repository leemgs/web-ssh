/* global Terminal, FitAddon, KeyVault */
'use strict';
const $ = (selector) => document.querySelector(selector);
const form = $('#connect-form');
const keyInput = $('#key');
const errorBox = $('#error');
const status = $('#status');
const section = $('#terminal-section');
const connectButton = $('#connect');
const hostInput = $('#host');
const hostPresets = document.querySelectorAll('[data-host]');
const rememberKey = $('#remember-key');
const savedKeyRow = $('#saved-key-row');
const savedKeyName = $('#saved-key-name');
const gatewayInput = $('#gateway');
const recentBox = $('#recent-connections');
const recentList = $('#recent-list');
const toastEl = $('#toast');

const HISTORY_KEY = 'orbit-ssh-history';
const GATEWAY_KEY = 'orbit-ssh-gateway';
const FONT_KEY = 'orbit-ssh-fontsize';
const MAX_HISTORY = 5;
const MAX_KEY_SIZE = 1024 * 1024;

let socket;
let terminal;
let fit;
let connectionSequence = 0;
let storedKey;
let lastAttempt = null;
let toastTimer = 0;

const defaultGateway = location.hostname.endsWith('github.io')
  ? 'wss://leemgs.mooo.com/ssh'
  : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ssh`;

function toast(message) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function setStatus(text, state) {
  status.textContent = text;
  status.dataset.state = state;
}

/* ---------- 중계 서버 주소 ---------- */
gatewayInput.value = new URLSearchParams(location.search).get('gateway') || localStorage.getItem(GATEWAY_KEY) || defaultGateway;
$('#reset-gateway').addEventListener('click', () => {
  gatewayInput.value = defaultGateway;
  try { localStorage.removeItem(GATEWAY_KEY); } catch (error) {}
  toast('중계 서버 주소를 기본값으로 되돌렸습니다.');
});

/* ---------- 최근 접속 기록 (비밀번호·키는 저장하지 않음) ---------- */
function readHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list.filter((item) => item && typeof item.host === 'string' && item.host) : [];
  } catch (error) {
    return [];
  }
}
function writeHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch (error) {}
}
function recordHistory(entry) {
  if (!entry || !entry.host) return;
  const list = readHistory().filter((item) => !(item.host === entry.host && item.port === entry.port && item.username === entry.username));
  list.unshift(entry);
  writeHistory(list.slice(0, MAX_HISTORY));
  renderHistory();
}
function renderHistory() {
  const list = readHistory();
  recentList.textContent = '';
  recentBox.hidden = list.length === 0;
  list.forEach((entry) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'recent-chip';
    chip.textContent = `${entry.username}@${entry.host}:${entry.port}`;
    chip.title = `${entry.username}@${entry.host}:${entry.port} 설정 불러오기`;
    chip.addEventListener('click', () => {
      hostInput.value = entry.host;
      form.port.value = entry.port || 22;
      form.username.value = entry.username || 'ubuntu';
      if (entry.gateway) gatewayInput.value = entry.gateway;
      syncHostPreset();
      errorBox.textContent = '';
      $('#password').focus();
      toast('최근 접속 정보를 불러왔습니다.');
    });
    recentList.appendChild(chip);
  });
}
$('#clear-history').addEventListener('click', () => {
  writeHistory([]);
  renderHistory();
  toast('최근 접속 기록을 지웠습니다.');
});
renderHistory();

/* ---------- 호스트 프리셋 ---------- */
function syncHostPreset() {
  hostPresets.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.host === hostInput.value.trim()));
  });
}
hostPresets.forEach((button) => button.addEventListener('click', () => {
  hostInput.value = button.dataset.host;
  syncHostPreset();
  hostInput.focus();
}));
hostInput.addEventListener('input', syncHostPreset);
syncHostPreset();

/* ---------- 개인 키 입력 · 기기 내 저장 ---------- */
keyInput.addEventListener('change', () => {
  $('#key-name').textContent = keyInput.files[0]?.name || 'SSH 인증서 / 개인 키 업로드';
  $('#passphrase-field').hidden = !keyInput.files[0];
  if (keyInput.files[0]) errorBox.textContent = '';
});

function showStoredKey(record) {
  storedKey = record;
  savedKeyRow.hidden = !record;
  savedKeyName.textContent = record ? `${record.name}${record.savedAt ? ` · ${new Date(record.savedAt).toLocaleDateString('ko-KR')}` : ''}` : '';
  if (record && !keyInput.files[0]) {
    $('#key-name').textContent = `${record.name} (저장됨)`;
    $('#passphrase-field').hidden = false;
  }
}
KeyVault.load().then(showStoredKey).catch(() => {
  $('#key-vault').hidden = true;
});

$('#forget-key').addEventListener('click', async () => {
  try {
    await KeyVault.remove();
    showStoredKey(null);
    $('#key-name').textContent = keyInput.files[0]?.name || 'SSH 인증서 / 개인 키 업로드';
    $('#passphrase-field').hidden = !keyInput.files[0];
    toast('이 기기에 저장된 개인 키를 삭제했습니다.');
  } catch (error) {
    errorBox.textContent = '저장된 개인 키를 삭제할 수 없습니다.';
  }
});

const readKey = (file) => file ? file.text() : Promise.resolve('');

/* ---------- 연결 ---------- */
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.textContent = '';
  const host = form.host.value.trim();
  const username = form.username.value.trim();
  const port = Number(form.port.value);
  const hasUploadedKey = Boolean(keyInput.files[0]);
  const hasStoredKey = Boolean(storedKey?.privateKey);
  if (!host) return errorBox.textContent = 'SSH 호스트를 입력해 주세요.';
  if (!username) return errorBox.textContent = 'SSH 아이디를 입력해 주세요.';
  if (!Number.isInteger(port) || port < 1 || port > 65535) return errorBox.textContent = '포트는 1~65535 사이여야 합니다.';
  if (!form.password.value && !hasUploadedKey && !hasStoredKey) return errorBox.textContent = '비밀번호 또는 개인 키가 필요합니다.';
  if (hasUploadedKey && keyInput.files[0].size > MAX_KEY_SIZE) return errorBox.textContent = '개인 키는 1MB 이하만 사용할 수 있습니다.';
  const gateway = gatewayInput.value.trim();
  if (!gateway || !/^wss?:\/\//i.test(gateway)) return errorBox.textContent = 'GitHub Pages에서 사용할 SSH 중계 서버(wss://) 주소를 입력해 주세요.';
  if (location.protocol === 'https:' && !gateway.startsWith('wss://')) return errorBox.textContent = 'HTTPS 페이지에서는 보안 중계 서버(wss://)만 사용할 수 있습니다.';
  try { localStorage.setItem(GATEWAY_KEY, gateway); } catch (error) {}

  socket?.close();
  const sequence = ++connectionSequence;
  lastAttempt = { host, port, username, gateway };
  connectButton.disabled = true;
  setStatus('연결 중', 'connecting');

  let connection;
  try {
    connection = new WebSocket(gateway);
  } catch (error) {
    connectButton.disabled = false;
    setStatus('오류', 'error');
    return errorBox.textContent = '중계 서버 주소가 올바르지 않습니다.';
  }
  socket = connection;

  const connectionTimeout = window.setTimeout(() => {
    if (connection.readyState === WebSocket.CONNECTING) {
      errorBox.textContent = '중계 서버 응답이 없어 연결을 취소했습니다.';
      connection.close();
    }
  }, 15_000);

  connection.addEventListener('open', async () => {
    window.clearTimeout(connectionTimeout);
    try {
      let uploadedKey = '';
      try {
        uploadedKey = await readKey(keyInput.files[0]);
      } catch (error) {
        errorBox.textContent = '개인 키 파일을 읽을 수 없습니다.';
        connection.close();
        return;
      }
      const privateKey = uploadedKey || storedKey?.privateKey || '';
      if (uploadedKey && rememberKey.checked) {
        try {
          await KeyVault.save(keyInput.files[0].name, uploadedKey);
          showStoredKey({ name: keyInput.files[0].name, privateKey: uploadedKey, savedAt: Date.now() });
        } catch (error) {
          toast('키를 이 기기에 저장하지 못했습니다. 이번 연결에는 그대로 사용합니다.');
        }
      }
      if (connection.readyState !== WebSocket.OPEN || sequence !== connectionSequence) return;
      connection.send(JSON.stringify({
        type: 'connect', host: form.host.value, port: form.port.value,
        username: form.username.value, password: form.password.value,
        privateKey, passphrase: form.passphrase.value
      }));
    } catch (error) {
      errorBox.textContent = '연결 정보를 준비하지 못했습니다.';
      connection.close();
    }
  });

  connection.addEventListener('message', ({ data }) => {
    if (sequence !== connectionSequence) return;
    try { handleMessage(JSON.parse(data)); }
    catch (error) {
      errorBox.textContent = error && error.message ? error.message : '중계 서버가 올바르지 않은 응답을 보냈습니다.';
      setStatus('오류', 'error');
      connectButton.disabled = false;
    }
  });

  connection.addEventListener('close', () => {
    window.clearTimeout(connectionTimeout);
    if (sequence !== connectionSequence) return;
    connectButton.disabled = false;
    if (status.dataset.state !== 'error') setStatus('연결 종료', 'idle');
    if (terminal && !section.hidden) terminal.writeln('\r\n\x1b[33m[세션이 종료되었습니다]\x1b[0m');
  });

  connection.addEventListener('error', () => {
    if (sequence !== connectionSequence) return;
    connectButton.disabled = false;
    errorBox.textContent = '중계 서버에 연결할 수 없습니다. 주소와 서버 상태를 확인해 주세요.';
    setStatus('오류', 'error');
  });
});

/* ---------- 터미널 ---------- */
function ensureTerminal() {
  if (terminal) return;
  if (typeof Terminal === 'undefined' || typeof FitAddon === 'undefined' || !FitAddon.FitAddon) {
    throw new Error('터미널 구성요소를 불러오지 못했습니다. 네트워크를 확인한 뒤 페이지를 새로고침해 주세요.');
  }
  const savedSize = Number(localStorage.getItem(FONT_KEY));
  const fontSize = Number.isFinite(savedSize) && savedSize >= 10 && savedSize <= 24 ? savedSize : 14;
  terminal = new Terminal({
    cursorBlink: true,
    fontFamily: "'JetBrains Mono', 'SFMono-Regular', ui-monospace, Consolas, monospace",
    fontSize,
    theme: { background: '#11130e', foreground: '#e8ebdf', cursor: '#c8ff3d', selectionBackground: '#6c7e42' }
  });
  fit = new FitAddon.FitAddon();
  terminal.loadAddon(fit);
  terminal.open($('#terminal'));
  terminal.attachCustomKeyEventHandler((event) => {
    if (event.type === 'keydown' && event.ctrlKey && event.shiftKey && (event.key === 'C' || event.key === 'c')) {
      copySelection();
      return false;
    }
    if (event.type === 'keydown' && event.ctrlKey && event.shiftKey && (event.key === 'V' || event.key === 'v')) {
      pasteClipboard();
      return false;
    }
    return true;
  });
  terminal.onData((data) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ type: 'input', data })));
}

function handleMessage(message) {
  if (!message || typeof message !== 'object') throw new Error('중계 서버가 올바르지 않은 응답을 보냈습니다.');
  if (message.type === 'error') {
    errorBox.textContent = message.message;
    setStatus('오류', 'error');
    connectButton.disabled = false;
    return;
  }
  if (message.type === 'ready') {
    setStatus('연결됨', 'connected');
    connectButton.disabled = false;
    section.hidden = false;
    $('#session-title').textContent = `${form.username.value}@${form.host.value}:${form.port.value}`;
    try {
      ensureTerminal();
    } catch (error) {
      errorBox.textContent = error.message;
      setStatus('오류', 'error');
      return;
    }
    try { fit.fit(); } catch (error) {}
    terminal.focus();
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    resize();
    if (lastAttempt) recordHistory(lastAttempt);
    toast('SSH 연결이 준비되었습니다.');
  }
  if (message.type === 'data') terminal?.write(message.data);
  if (message.type === 'closed') socket?.close();
}

function resize() {
  if (terminal && fit && socket?.readyState === WebSocket.OPEN) {
    try {
      fit.fit();
      socket.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }));
    } catch (error) {}
  }
}
window.addEventListener('resize', resize);

/* ---------- 터미널 도구 ---------- */
async function copySelection() {
  const selection = terminal?.getSelection();
  if (!selection) {
    toast('먼저 터미널에서 복사할 텍스트를 선택하세요.');
    return;
  }
  try {
    await navigator.clipboard.writeText(selection);
    toast('선택한 내용을 복사했습니다.');
  } catch (error) {
    errorBox.textContent = '클립보드 복사 권한을 확인해 주세요.';
  }
  terminal?.focus();
}

async function pasteClipboard() {
  try {
    const content = await navigator.clipboard.readText();
    if (content && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'input', data: content }));
  } catch (error) {
    errorBox.textContent = '클립보드 붙여넣기 권한을 확인해 주세요.';
  }
  terminal?.focus();
}

function changeFontSize(delta) {
  if (!terminal) return;
  const next = Math.min(24, Math.max(10, (terminal.options.fontSize || 14) + delta));
  terminal.options.fontSize = next;
  try { localStorage.setItem(FONT_KEY, String(next)); } catch (error) {}
  resize();
  toast(`글자 크기 ${next}px`);
}

function saveLog() {
  if (!terminal) return;
  const buffer = terminal.buffer.active;
  const lines = [];
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i);
    lines.push(line ? line.translateToString(true) : '');
  }
  const text = lines.join('\n').replace(/\s+$/, '') + '\n';
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `orbit-session-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('세션 로그를 텍스트 파일로 저장했습니다.');
}

$('#font-decrease').addEventListener('click', () => changeFontSize(-1));
$('#font-increase').addEventListener('click', () => changeFontSize(1));
$('#copy').addEventListener('click', copySelection);
$('#paste').addEventListener('click', pasteClipboard);
$('#clear').addEventListener('click', () => { terminal?.clear(); terminal?.focus(); });
$('#save-log').addEventListener('click', saveLog);
$('#disconnect').addEventListener('click', () => {
  socket?.send(JSON.stringify({ type: 'disconnect' }));
  socket?.close();
  toast('연결을 종료했습니다.');
});
$('#fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await section.requestFullscreen();
  } catch (error) {
    errorBox.textContent = '전체 화면을 시작할 수 없습니다.';
  }
  window.setTimeout(resize, 50);
});
document.addEventListener('fullscreenchange', resize);
