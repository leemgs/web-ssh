# ORBIT (Web SSH)

브라우저와 대상 서버 사이에 Node.js 중계 서버를 두는 웹 SSH 터미널입니다. 접속 정보와 개인 키는 중계 서버의 메모리에서 해당 세션에만 사용하며 저장하지 않습니다. 브라우저와 중계 서버 사이는 HTTPS/WSS로, 중계 서버와 SSH 서버 사이는 SSH로 보호해야 합니다.

> 브라우저에서 SSH 터미널을 쓰기 위한 웹 앱과 Node.js 중계 서버가 이 `docs/` 폴더에 함께 들어 있습니다. 이 문서 하나로 구조·세션 흐름·실행·배포 경로를 봅니다.

## 한눈에 보기

| 항목 | 값 | 근거 |
|---|---|---|
| 기본 포트 | `3000` (`PORT` 환경 변수) | `server.js` |
| WebSocket 경로 | `/ssh` | `server.js` |
| 상태 확인 | `GET /health` → `{ status: 'ok' }` | `server.js` |
| SSH 접속 대기 시간 | 15초 (`CONNECT_TIMEOUT = 15_000`) | `config.js` |
| keepalive | 10초 간격, 최대 3회 | `config.js` |
| 개인 키 크기 한도 | 1MB | `config.js` (`MAX_KEY_SIZE`) |
| 비밀번호·키 암호 크기 한도 | 16KB | `config.js` (`MAX_CREDENTIAL_SIZE`) |
| 정적 파일 화이트리스트 | 7개 항목 | 아래 [실행](#실행) 절 |
| 런타임 | Node 20 이상 · Docker `node:22-alpine` | `package.json`, `Dockerfile` |
| 테스트 | 2개 파일 (`test/server.test.js`, `test/http.test.js`) | `npm test` = `node --test` |

## 연결과 보관 위치

```mermaid
flowchart LR
    Browser["브라우저 · 접속 입력"] -->|"HTTPS / WSS"| Relay["Node.js 중계 · 세션 메모리"]
    Relay -->|"SSH"| Host["대상 SSH 서버"]
    Browser -. "선택 저장 / 삭제" .- Vault["IndexedDB · AES-GCM"]
```

| 구성 | 책임 | 보관 기준 |
|---|---|---|
| 브라우저 | 접속 입력·화면·선택 저장 | 선택한 개인 키만 암호화하여 보관 |
| 중계 | 브라우저 연결과 SSH 연결 사이 전달 | 세션 메모리; 종료 시 해제 |
| 대상 서버 | 실제 인증과 명령 실행 | 대상 서버 운영 정책에 따라 별도 관리 |

근거: 이 문서의 실행·배포 절차 및 [접속 화면](index.html). 해당 그림은 연결 구조이며 중계 서버 운영 환경의 보안을 보증하지 않습니다.

## 세션 흐름

```mermaid
sequenceDiagram
    participant B as 브라우저 (app.js)
    participant R as 중계 서버 (server.js)
    participant H as 대상 SSH 서버
    B->>R: WebSocket /ssh 연결
    B->>R: connect (호스트·포트·아이디·비밀번호 또는 개인 키)
    R->>R: validateConnection 검사
    R->>H: SSH 연결 (ssh2)
    H-->>R: 셸 열림
    R-->>B: ready
    loop 세션 동안
        B->>R: input / resize
        R->>H: 키 입력 · 창 크기
        H-->>R: 출력
        R-->>B: data
    end
    B->>R: disconnect
    R-->>B: closed
    Note over R: 세션 종료 시 접속 정보를 메모리에서 해제
```

근거: `server.js`의 메시지 종류(`connect`, `input`, `resize`, `disconnect` / `ready`, `data`, `closed`, `error`)와 이 문서의 보관 기준.

## 실행

```bash
cd docs
npm install
npm start
```

브라우저에서 `http://localhost:3000`을 열고 호스트, 포트, 아이디와 비밀번호 또는 개인 키를 입력합니다. **이 기기에 개인 키 저장**을 선택하면 AES-GCM으로 암호화한 키와 추출 불가능한 암호화 키를 해당 브라우저의 IndexedDB에 보관하므로, 같은 모바일폰이나 PC에서는 다음 접속부터 파일을 다시 고르지 않아도 됩니다. 저장된 키는 연결 화면에서 언제든 삭제할 수 있으며 공용 기기에서는 이 옵션을 해제해야 합니다. 암호화된 개인 키의 암호는 저장하지 않습니다.

비밀번호 기반 keyboard-interactive 인증도 지원합니다. 비밀번호, 키 암호 및 개인 키는 중계 서버에 저장하지 않고 WebSocket/SSH 세션이 끝나면 메모리에서 해제합니다. 인터넷에 공개할 때는 반드시 HTTPS/WSS 역방향 프록시, 접근 제어, 연결 속도 제한 및 방화벽을 구성하세요.

연결 후에는 일반 SSH 터미널처럼 키보드 입력, ANSI 색상, 화면 크기 변경을 사용할 수 있습니다. 터미널 상단의 도구 모음에서는 선택 영역 복사(Ctrl+Shift+C), 클립보드 붙여넣기(Ctrl+Shift+V), 화면 지우기, 글자 크기 조절, 세션 로그 텍스트 저장, 전체 화면 전환 및 연결 종료를 지원합니다. 최근 접속 기록(호스트·포트·아이디·중계 주소)은 브라우저에 기억하며 비밀번호와 개인 키는 기록하지 않습니다. 클립보드 기능은 브라우저 보안 정책에 따라 HTTPS 또는 localhost에서 사용자 권한 승인이 필요할 수 있습니다.

### 터미널 기능 한눈에

| 기능 | 내용 |
|---|---|
| ⌨️ 일반 터미널 | 키보드 입력, ANSI 색상, 화면 크기 변경 |
| 📋 복사·붙여넣기 | Ctrl+Shift+C / Ctrl+Shift+V (HTTPS 또는 localhost에서 권한 승인이 필요할 수 있음) |
| 🧹 화면·글자 | 화면 지우기, 글자 크기 조절, 전체 화면 전환 |
| 💾 세션 로그 | 세션 로그 텍스트 저장 |
| 🕘 최근 접속 | 호스트·포트·아이디·중계 주소만 기억 (비밀번호·개인 키 제외) |
| 🔐 개인 키 저장 | 선택 시 AES-GCM 암호화 후 IndexedDB 보관, 연결 화면에서 삭제 가능 |

터미널 라이브러리(xterm.js와 FitAddon)는 `vendor/` 디렉터리에 포함되어 있어 외부 CDN 없이 동작합니다. `server.js`는 정적 파일 화이트리스트로 `index.html`, `styles.css`, `app.js`, `key-vault.js`, `assets/site.js`, `config/access.json`, `vendor/*`만 제공합니다.

### 어떤 방식으로 띄울까

```mermaid
flowchart TD
    Q{"어디서 쓰나요?"} -->|"내 PC에서 시험"| L["cd docs · npm install · npm start"] --> L2["http://localhost:3000"]
    Q -->|"컨테이너"| D["docker build -t web-ssh . · docker run -p 3000:3000"]
    Q -->|"GitHub Pages 화면 사용"| P["정적 화면은 Pages에서 제공"]
    P --> R["server.js를 TCP 연결 가능한 Node.js 호스팅에 배포"]
    R --> E["ALLOWED_ORIGINS 설정"]
    E --> W{"웹 서버"}
    W -->|"Nginx"| N["documents/wss-ws-setup.md"]
    W -->|"Apache"| A["documents/wss-ws-apache-setup.md"]
```

## GitHub Pages에서 사용

GitHub Pages는 정적 파일만 제공하므로 브라우저에서 SSH의 TCP 소켓을 직접 열 수 없습니다. `server.js`를 TCP 연결이 가능한 별도 Node.js 호스팅에 배포한 뒤 다음 환경 변수를 설정하세요.

```bash
ALLOWED_ORIGINS=https://leemgs.github.io npm start
```

GitHub Pages에서는 `leemgs.mooo.com`과 `wss://leemgs.mooo.com/ssh`가 각각 SSH 호스트와 중계 서버의 기본값으로 제공됩니다. 다른 서버를 사용할 때는 입력값을 변경하면 되고, 중계 서버 주소는 브라우저에 저장되며 URL의 `?gateway=wss://...` 매개변수로 미리 지정할 수도 있습니다. 중계 서버에는 반드시 TLS, 인증/접근 제어, 연결 속도 제한과 대상 네트워크 방화벽을 적용해야 합니다.

Ubuntu 24.04 서버에 배포하려면 사용하는 웹 서버에 따라 다음 매뉴얼을 참고하세요.

- [Nginx 기반 WSS/WS 중계 서버 구축](../documents/wss-ws-setup.md)
- [Apache 기반 WSS/WS 중계 서버 구축](../documents/wss-ws-apache-setup.md)

## docs/ 파일 지도

| 파일 | 역할 |
|---|---|
| `server.js` | 정적 파일 화이트리스트 제공 + WebSocket(`/ssh`) ↔ SSH(ssh2) 중계, `/health` |
| `config.js` | SSH 접속 정보 검증(`validateConnection`) · 크기 제한 |
| `index.html` · `app.js` · `styles.css` | 터미널 UI (xterm.js) |
| `key-vault.js` | 개인 키를 IndexedDB에 AES-GCM으로 암호화 보관 |
| `assets/site.js` · `config/access.json` | 접속 코드 게이트 — 코드의 SHA-256 해시만 저장 (평문 미저장) |
| `vendor/` | xterm.js · xterm.css · addon-fit.js (CDN 없이 동작) |
| `test/` | `node:test` 테스트 |
| `package.json` · `Dockerfile` | 의존성(express, ssh2, ws)과 컨테이너 이미지 |

> [!WARNING]
> 접속 코드 게이트는 정적 사이트의 간단한 접근 제한일 뿐 보안 경계가 아닙니다(루트 `README.md` 참고). 공개 배포 시에는 위 절차대로 TLS, 접근 제어, 속도 제한, 방화벽을 적용하세요.
