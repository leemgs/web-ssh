<p align="center">
  <img src="assets/repo-logo.svg" alt="web-ssh logo" width="100%">
</p>

# ORBIT (Web SSH)

브라우저와 대상 서버 사이에서 Node.js 중계 서버를 사용하는 웹 SSH 터미널입니다. 웹 앱과 로컬 개발 방법은 [`docs/README.md`](docs/README.md)를 참고하세요.

## 배포 문서

- [Ubuntu 24.04 + Nginx에서 WSS/WS 중계 서버 구축](documents/wss-ws-setup.md)
- [Ubuntu 24.04 + Apache에서 WSS/WS 중계 서버 구축](documents/wss-ws-apache-setup.md)

두 문서 모두 기존 `docs/server.js`를 systemd 서비스로 실행하고, 선택한 웹 서버와 Let's Encrypt를 이용해 `wss://` 엔드포인트를 구성하는 과정을 설명합니다.

## 접속 코드 게이트

이 사이트는 초대받은 사용자를 위한 정보 공간으로, 간단한 접속 코드 게이트가 적용되어 있습니다.

- 구현: `docs/assets/site.js`의 `initAuth()` / `unlock()`
- 설정: `docs/config/access.json`에 접속 코드의 SHA-256 해시(`digests`)만 저장 (평문 비밀번호는 저장하지 않음)
- 동작: 입력한 코드를 브라우저에서 SHA-256으로 해시한 뒤 `access.json`의 digest 값과 비교해 일치하면 `sessionStorage`에 접근 허용 상태를 기록

> ⚠️ 정적 사이트의 간단한 접근 제한이며, 민감정보 보호 목적이 아닙니다. 해시가 클라이언트에 노출되므로 진짜 보안 경계로 사용하지 마세요.

### 접속 코드 변경 방법

1. 새 코드를 정합니다.
2. SHA-256 해시를 계산합니다.

   ```bash
   node -e "const c=require('crypto');console.log(c.createHash('sha256').update('새코드').digest('hex'))"
   ```

3. `docs/config/access.json`의 `digests` 값을 교체하고 `version`을 올립니다. (version을 올리면 이미 입장한 세션도 다시 코드를 입력해야 합니다.)
