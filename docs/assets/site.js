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
    const res = await fetch(CONFIG_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('접근 설정을 불러오지 못했습니다.');
    const cfg = await res.json();
    const digests = Array.isArray(cfg.digests) ? cfg.digests : (cfg.digest ? [cfg.digest] : []);
    return { version: String(cfg.version), digests: digests.map((d) => String(d).toLowerCase()) };
  }

  function isUnlocked(version) {
    return sessionStorage.getItem(STORE_KEY) === version;
  }

  function reveal() {
    document.documentElement.classList.remove('gated');
    const gate = document.getElementById('access-gate');
    if (gate) gate.remove();
  }

  // 입력 코드를 해시해 access.json 의 digest 와 비교, 일치하면 sessionStorage 에 기록
  async function unlock(code, config) {
    const digest = await sha256Hex(code.trim());
    if (!config.digests.includes(digest)) return false;
    sessionStorage.setItem(STORE_KEY, config.version);
    reveal();
    return true;
  }

  function buildGate() {
    const gate = document.createElement('div');
    gate.id = 'access-gate';
    gate.innerHTML = '<form class="gate-box" autocomplete="off">'
      + '<div class="gate-logo">›_</div><h2>초대된 사용자 전용</h2>'
      + '<p>접속 코드를 입력해 주세요.</p>'
      + '<input id="gate-code" type="password" placeholder="접속 코드" required autofocus>'
      + '<button type="submit">입장</button><p class="gate-error" role="alert"></p></form>';
    document.body.appendChild(gate);
    return gate;
  }

  async function initAuth() {
    document.documentElement.classList.add('gated');
    let config;
    try {
      config = await loadConfig();
    } catch (err) {
      buildGate().querySelector('.gate-error').textContent = err.message;
      return;
    }
    if (isUnlocked(config.version)) return reveal();
    const gate = buildGate();
    const error = gate.querySelector('.gate-error');
    gate.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      error.textContent = '';
      try {
        const ok = await unlock(gate.querySelector('#gate-code').value, config);
        if (!ok) { error.textContent = '접속 코드가 올바르지 않습니다.'; gate.querySelector('#gate-code').select(); }
      } catch (err) {
        error.textContent = err.message;
      }
    });
  }

  window.initAuth = initAuth;
  window.unlock = unlock;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAuth);
  else initAuth();
})();
