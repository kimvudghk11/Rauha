# Rauha 1.0.0 서비스 아키텍처

2026-12-16 · 문서만 작성. 근거와 결정(D1~D8)은 `mcp-gateway-redesign-plan.md`. 이 문서는 그림이다.
점선(`- - -`)은 선택 기능(서버 연결)이고, 실선은 서버 없이도 되는 기본 경로다.
D1(종단 간 암호화)·D2(PC 중계)는 추천안을 그렸다. 확정 전이다.

## 1. 전체 구조

```
 ┌───────────────────────────── 사용자 PC ─────────────────────────────┐
 │                                                                      │
 │  [Electron 데스크톱]                                                 │
 │   ├ Renderer (바닐라 TS, 탭 13개 + 설정>연결/기기)                   │
 │   ├ Main (IPC ~220, guardIpcMain)                                    │
 │   │   ├ team/compose ─ 승인 포트 Approvals ┬ LocalApprovals (기본)   │
 │   │   │                                    └ RemoteApprovals (선택)  │
 │   │   └ relay/ (터널 클라이언트·페어링·암호화·키 보관 safeStorage)   │
 │   └ Core (DDD)                                                       │
 │       orchestration ─ Agent SDK query() ─▶ Claude Code 바이너리 ─▶ Claude
 │                     └ tool-guard(PreToolUse 훅)                      │
 │                                  │ stdio MCP                         │
 │                                  ▼                                   │
 │  [로컬 MCP 서버 rauha-mcp (Node)] ◀─── stdio ─── [에디터: VS Code·   │
 │    읽기 도구 11개 + 시크릿 정책(.rauhaignore)      Claude Code·Cursor]│
 │    git · gh · 파일 · 의존성 · CI                                     │
 │                                                                      │
 │  로컬 저장: ~/.rauha (JSON·SQLite·TOML)  ← 서버로 안 나감            │
 └──────────────────────────────┬───────────────────────────────────────┘
                                │ - - - WebSocket(TLS, 암호문) - - -
                                ▼
 ┌─────────────────── 클라우드: Spring Boot 게이트웨이 ─────────────────┐
 │  API (REST /v1)                 WebSocket 터널                       │
 │   ├ account  (OAuth: GitHub·Apple)   ├ presence(연결 상태)           │
 │   ├ device   (공개키·푸시 토큰·폐기) ├ 요청-응답 상관(tool.call/result)
 │   ├ pairing  (코드·QR·지문)          └ 재접속 시 미전달분 재전송     │
 │   ├ approval (암호문·상태 전이·만료)                                 │
 │   ├ push     (APNs/FCM, 본문은 일반 문구)                            │
 │   ├ mcpgateway (POST /v1/mcp, Streamable HTTP, 읽기 도구만)          │
 │   └ audit    (메타만, 내용 없음)                                     │
 │                         │                                            │
 │                  [PostgreSQL*]   (*D3 미확정)                        │
 └───────┬───────────────────────────────┬──────────────────────────────┘
         │ - - - WebSocket/REST - - -     │ - - - HTTPS + Bearer - - -
         ▼                               ▼
 ┌──────────────────┐           ┌────────────────────────────┐
 │ [모바일 Flutter]  │◀─ 푸시 ──│ 원격 에디터/AI 클라이언트   │
 │  로그인·페어링    │  APNs     │  (원격 MCP 로 PC 도구 호출) │
 │  승인 목록·상세   │           └────────────────────────────┘
 │  승인/거절        │
 └──────────────────┘
```

## 2. 승인 흐름(원격)

```
 에이전트가 위험 도구 호출
   → tool-guard(PreToolUse) → Approvals.ask()
       ├ 로컬 카드 표시 ────────────────────────────┐
       └ RemoteApprovals: 암호화 → approval.requested ─▶ 게이트웨이
                                                      ├ DB 저장(pending)
                                                      └ 푸시("승인 요청 1건") ─▶ 폰
 폰: 앱 열기 → 목록 조회 → 해독 → 승인/거절 ─▶ 게이트웨이
       └ 조건부 갱신(pending→결정, 먼저 온 답만 성공) ─▶ approval.decided ─▶ PC
 PC: 먼저 온 쪽(로컬 또는 원격)으로 resolve, 반대편 카드 닫음
 오프라인·만료: 로컬 카드만 남음(원격이 안 돼도 흐름은 안 멈춤)
```

## 3. 원격 MCP 흐름(PC 중계)

```
 원격 클라이언트 ─ POST /v1/mcp(tools/call) ─▶ 게이트웨이
   ├ 토큰·범위·허용 목록 검사(읽기 도구만)
   ├ PC 온라인:  tool.call ─▶ PC ─▶ 로컬 MCP 서버 ─▶ tool.result ─▶ 응답
   └ PC 오프라인: "기기 오프라인" 오류(캐시·추측 금지)
```

## 4. 신뢰 경계와 데이터

| 데이터 | 위치 | 서버로 나가나 |
|---|---|---|
| 소스·git 내용·시크릿 파일 | PC | 아니오(원격 MCP 호출 결과로 요청 시에만, 시크릿 정책 통과분) |
| 하루 기억·회의 노트·기억 DB·회사 장부 | PC | 아니오 |
| Claude 로그인·토큰 | PC(`CLAUDE_CONFIG_DIR`) | 아니오 |
| 승인 본문(명령어·경로) | PC·폰 | 암호문만 |
| 계정·기기 공개키·푸시 토큰·승인 상태·감사 메타 | 서버 DB | 예 |

## 5. 배포 단위

| 단위 | 빌드 | 배포 |
|---|---|---|
| 데스크톱 | electron-builder(mac dmg·zip, win nsis) | GitHub Releases(현행) |
| 로컬 MCP 서버 | esbuild 번들(alias 방식) | 데스크톱에 포함 + 플러그인/`.mcp.json` 배포 |
| 게이트웨이 | Gradle(Java 21) 컨테이너 | 대상 미정(인프라는 읽기 조회 후 결정) |
| 모바일 | Flutter | TestFlight → App Store |

## 6. 1.0.0 포함/제외

| 포함(P1~P4 + 최소 모바일) | 제외(1.0 이후) |
|---|---|
| 로컬 MCP 서버, 데스크톱의 로컬 MCP 사용, 게이트웨이 뼈대, 페어링, 원격 승인, 모바일 승인 2화면 | 원격 MCP 입구(P6), Android, 팀·결제, 서버의 모델 호출, 에디터(IDE) 신규 제작 |

원격 MCP(P6)를 1.0 에 넣을지는 문서 12절 질문 5번과 함께 정한다.
