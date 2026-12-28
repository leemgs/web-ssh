<p align="center">
  <img src="assets/repo-logo.svg" alt="web-ssh logo" width="100%">
</p>

# ORBIT (Web SSH)

브라우저와 대상 서버 사이에서 Node.js 중계 서버를 사용하는 웹 SSH 터미널입니다. 웹 앱과 로컬 개발 방법은 [`docs/README.md`](docs/README.md)를 참고하세요.

## 저장소 구조

```text
.
├── docs/                      # 웹 앱 + Node.js 중계 서버 (GitHub Pages 게시 폴더)
│   ├── server.js              # Express 정적 파일 화이트리스트 + WebSocket(/ssh) ↔ SSH(ssh2) 중계, /health
│   ├── config.js              # SSH 접속 정보 검증(validateConnection) · 크기 제한
│   ├── index.html · app.js · styles.css   # 터미널 UI (xterm.js)
│   ├── key-vault.js           # 개인 키를 IndexedDB에 AES-GCM으로 암호화 보관
│   ├── assets/site.js         # 접속 코드 게이트
│   ├── config/access.json     # 접속 코드 SHA-256 해시
│   ├── vendor/                # xterm.js · xterm.css · addon-fit.js (CDN 없이 동작)
│   ├── test/                  # node:test 테스트 (server.test.js, http.test.js)
│   ├── package.json           # express, ssh2, ws (Node 20 이상)
│   ├── Dockerfile             # node:22-alpine 이미지
│   └── README.md              # 웹 앱 사용법 · 로컬 실행
├── documents/                 # Nginx / Apache WSS 배포 매뉴얼
└── assets/repo-logo.svg
```

## 실행 · 테스트

```bash
cd docs
npm install
npm start        # http://localhost:3000
npm test         # node --test (test/*.test.js)
```

환경 변수: `PORT`(기본 `3000`), `ALLOWED_ORIGINS`(쉼표로 구분한 허용 Origin 목록, 비우면 Origin 검사 안 함 — 공개 배포 시 반드시 지정).

Docker로 실행하려면 `docs/`에서 `docker build -t web-ssh .` 후 `docker run -p 3000:3000 -e ALLOWED_ORIGINS=... web-ssh`처럼 사용합니다.

## 배포 문서

- [Ubuntu 24.04 + Nginx에서 WSS/WS 중계 서버 구축](documents/wss-ws-setup.md)
- [Ubuntu 24.04 + Apache에서 WSS/WS 중계 서버 구축](documents/wss-ws-apache-setup.md)

두 문서 모두 기존 `docs/server.js`를 systemd 서비스로 실행하고, 선택한 웹 서버와 Let's Encrypt를 이용해 `wss://` 엔드포인트를 구성하는 과정을 설명합니다.

## 접속 코드 게이트

이 사이트는 초대받은 사용자를 위한 정보 공간으로, 간단한 접속 코드 게이트가 적용되어 있습니다.

- 구현: `docs/assets/site.js`의 `initAuth()` / `unlock()`
- 설정: `docs/config/access.json`에 접속 코드의 SHA-256 해시(`digests`)만 저장 (평문 비밀번호는 저장하지 않음)
- 동작: 입력한 코드를 브라우저에서 SHA-256으로 해시한 뒤 `access.json`의 digest 값과 비교해 일치하면 그 digest를 `localStorage`의 leemgs.github.io 공통 키 `leemgs_pages_access_v1`에 기록합니다(막힌 환경은 `sessionStorage`로 폴백). 같은 origin의 다른 프로젝트 사이트와 허용 상태를 공유하며, 저장된 digest가 `access.json`의 `digests`에 없으면 다시 코드를 입력해야 합니다.

> ⚠️ 정적 사이트의 간단한 접근 제한이며, 민감정보 보호 목적이 아닙니다. 해시가 클라이언트에 노출되므로 진짜 보안 경계로 사용하지 마세요.

### 접속 코드 변경 방법

1. 새 코드를 정합니다.
2. SHA-256 해시를 계산합니다.

   ```bash
   node -e "const c=require('crypto');console.log(c.createHash('sha256').update('새코드').digest('hex'))"
   ```

3. `docs/config/access.json`의 `digests` 값을 교체하고 `version`을 올립니다. 기존 digest를 목록에서 빼면 그 코드로 입장한 브라우저도 다시 코드를 입력해야 합니다. (현재 `site.js`는 `version` 값만으로는 허용 상태를 무효화하지 않습니다.)
