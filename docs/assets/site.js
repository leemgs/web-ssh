'use strict';
/* 간단한 접속 코드 게이트 (정적 사이트용, 민감정보 보호 목적 아님) */
(function () {
  const CONFIG_URL = './config/access.json';
  const STORE_KEY = 'orbit-access';

  async function sha256Hex(text) {
    if (!(window.crypto && crypto.subtle)) throw new Error('이 브라우저는 보안 컨텍스트(HTTPS)에서만 사용할 수 있습니다.');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function loadConfig() {
    let res;
    try {
      res = await fetch(CONFIG_URL, { cache: 'no-store' });
    } catch (error) {
      throw new Error('접근 설정에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.');
    }
    if (!res.ok) throw new Error('접근 설정을 불러오지 못했습니다.');
    const cfg = await res.json();
    const digests = Array.isArray(cfg.digests) ? cfg.digests : (cfg.digest ? [cfg.digest] : []);
    if (!digests.length) throw new Error('접근 코드 설정이 비어 있습니다.');
    return { version: String(cfg.version), digests: digests.map((d) => String(d).toLowerCase()) };
  }

  function readSession() {
    try { return sessionStorage.getItem(STORE_KEY); } catch (error) { return null; }
  }

  function writeSession(version) {
    try { sessionStorage.setItem(STORE_KEY, version); } catch (error) {}
  }

  function isUnlocked(version) {
    return readSession() === version;
  }

  function reveal() {
    document.documentElement.classList.remove('gated');
    const gate = document.getElementById('access-gate');
    if (gate) gate.remove();
  }

  // 입력 코드를 해시해 access.json 의 digest 와 비교, 일치하면 sessionStorage 에 기록
  async function unlock(code, config) {
    if (!config || !Array.isArray(config.digests)) return false;
    const digest = await sha256Hex(code.trim());
    if (!config.digests.includes(digest)) return false;
    writeSession(config.version);
    reveal();
    return true;
  }

  function buildGate() {
    const gate = document.createElement('div');
    gate.id = 'access-gate';
    gate.innerHTML = '<form class="gate-box" autocomplete="off">'
      + '<div class="gate-logo" aria-hidden="true">›_</div><h2>초대된 사용자 전용</h2>'
      + '<p>접속 코드를 입력해 주세요.</p>'
      + '<input id="gate-code" type="password" placeholder="접속 코드" aria-label="접속 코드" required autofocus>'
      + '<button type="submit">입장</button><p class="gate-error" role="alert"></p></form>';
    document.body.appendChild(gate);
    return gate;
  }

  function setGateState(gate, errorEl, config) {
    const form = gate.querySelector('form');
    // 기존 리스너를 교체하기 위해 폼을 새로 붙인다.
    const fresh = form.cloneNode(true);
    form.replaceWith(fresh);
    const error = fresh.querySelector('.gate-error');
    error.textContent = '';
    fresh.addEventListener('submit', async (event) => {
      event.preventDefault();
      error.textContent = '';
      if (!config) return;
      const value = fresh.querySelector('#gate-code').value;
      if (!value.trim()) { error.textContent = '접속 코드를 입력해 주세요.'; return; }
      if (!(window.crypto && crypto.subtle)) { error.textContent = '이 브라우저는 보안 컨텍스트(HTTPS)에서만 사용할 수 있습니다.'; return; }
      try {
        const ok = await unlock(value, config);
        if (!ok) {
          error.textContent = '접속 코드가 올바르지 않습니다.';
          const field = fresh.querySelector('#gate-code');
          field.select();
        }
      } catch (err) {
        error.textContent = err.message || '접속 코드를 확인할 수 없습니다.';
      }
    });
    const field = fresh.querySelector('#gate-code');
    if (field) field.focus();
    return fresh;
  }

  async function initAuth() {
    document.documentElement.classList.add('gated');
    if (document.getElementById('access-gate')) return;
    let config = null;
    let loadError = null;
    try {
      config = await loadConfig();
    } catch (err) {
      loadError = err;
    }
    if (config && isUnlocked(config.version)) return reveal();

    const gate = buildGate();
    const freshForm = setGateState(gate, gate.querySelector('.gate-error'), config);
    if (loadError) {
      freshForm.querySelector('.gate-error').textContent = loadError.message;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '다시 시도';
      retry.style.marginTop = '8px';
      retry.addEventListener('click', () => { gate.remove(); initAuth(); });
      freshForm.appendChild(retry);
    }
  }

  window.initAuth = initAuth;
  window.unlock = unlock;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAuth);
  else initAuth();
})();
