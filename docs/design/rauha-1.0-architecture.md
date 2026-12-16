# Rauha 1.0.0 서비스 아키텍처

2026-12-16 2판 · 문서만 작성. 근거와 결정(D0~D15)은 `mcp-gateway-redesign-plan.md` 2판, 로컬 MCP·플러그인은 `mcp-plugin-plan.md`. 이 문서는 한 장 요약과 그림이다.
점선(`- - -`)은 켜는 기능(서버 연결)이고, 실선은 서버 없이도 되는 기본 경로다.
D0(구독 로그인 경로)·D1(E2E)은 추천안으로 그렸다. 확정 전이다.

## 0. 사업 전제(먼저 읽기)

- **rauha 는 전부 무료다.** 사용자에게 AI 비용도 도구 비용도 받지 않고, 수익은 rauha 바깥에서 낸다(D13, 사용자 결정). 결제·구독·라이선스 검사는 만들지 않는다.
- **서버 비용은 운영자가 진다.** 그래서 게이트웨이는 원격 승인을 켠 사람만 쓰고, 1.0 은 최소 구성으로 시작하며 월 비용 상한과 차단 스위치를 둔다(D15).
- **인증:** 구독 로그인(수정하지 않은 실행 파일의 `auth login`)을 기본으로 두고, 사용자 본인 API 키(BYOK)를 선택지로 더한다. Agent SDK 문서상 제3자 제품의 구독 로그인 제공은 "사전 승인" 대상이지만, 무료이고 공식 실행 파일 방식이라 위험이 낮은 회색지대로 본다. Anthropic 에 서면으로 묻고 "불가"면 BYOK 만으로 바꾼다(D0). rauha 는 어떤 자격 증명도 읽거나 옮기지 않는다. 원문은 게이트웨이안 §1-3.
- **첫 사용자는 개인 개발자**, 팀 기능은 2단계(D9). DB 에는 조직 키를 처음부터 둔다.

## 1. 전체 구조

```
 ┌───────────────────────────── 사용자 PC ─────────────────────────────┐
 │                                                                      │
 │  [Electron 데스크톱]                                                 │
 │   ├ Renderer (TS, 탭 + 설정>연결·기기, 설정>API 키)                  │
 │   ├ Main (IPC 221건, guardIpcMain)                                   │
 │   │   ├ auth ─ 구독 로그인(기본) / BYOK 키(선택, safeStorage)        │
 │   │   ├ team/compose ─ 승인 포트 Approvals ┬ LocalApprovals (기본)   │
 │   │   │                                    └ RemoteApprovals (선택)  │
 │   │   └ relay/ (터널 클라이언트·페어링·암호화·키 보관 safeStorage)   │
 │   └ Core (DDD)                                                       │
 │       orchestration ─ Agent SDK query() ─▶ Claude Code 실행 파일 ─▶ Claude
 │                     ├ tool-guard(PreToolUse 훅)                      │
 │                     └ 인프로세스 MCP(도구 17개) ┐                    │
 │                                                 │ 같은 처리 함수     │
 │  [로컬 MCP 서버 rauha-mcp] ◀── stdio ── [에디터: Claude Code CLI·    │
 │    읽기 도구 11개 ─────────────────┘      VS Code 확장]             │
 │    비밀 파일 정책(.rauhaignore) · git · gh · 파일 · 의존성 · CI      │
 │                                                                      │
 │  로컬 저장: ~/.rauha (JSON·SQLite·TOML)  ← 서버로 안 나감            │
 └──────────────────────────────┬───────────────────────────────────────┘
                                │ - - - WebSocket(TLS, 승인은 암호문) - - -
                                ▼
 ┌─────────────────── 클라우드: Spring Boot 게이트웨이 ─────────────────┐
 │  API (REST /v1)                     WebSocket 터널                   │
 │   ├ account  (조직·계정·구독, 토큰 검증 ← 외부 인가 서버, 탈퇴)       │
 │   ├ device   (공개키·푸시 토큰·폐기) ├ presence(연결 상태)           │
 │   ├ pairing  (코드·QR·지문·시도 제한)├ 프로토콜 버전 확인            │
 │   ├ approval (암호문·상태 전이·만료) └ 재접속 시 미전달분 재전송     │
 │   ├ push     (SQS → worker → SNS → APNs, 본문은 일반 문구)            │
 │   └ audit    (메타만, 내용 없음)                                     │
 │   (mcpgateway: 1.0 제외, D10)                                        │
 │                         │                                            │
 │                  [PostgreSQL]  [Valkey: 태스크 간 전달]              │
 └───────┬──────────────────────────────────────────────────────────────┘
         │ - - - HTTPS - - -  /  APNs 푸시
         ▼
 ┌──────────────────┐
 │ [모바일 Flutter]  │
 │  로그인·페어링    │
 │  승인 목록·상세   │
 │  승인/거절·탈퇴   │
 └──────────────────┘
```

## 2. 승인 흐름(원격)

```
 에이전트가 허락이 필요한 도구 호출
   → tool-guard(PreToolUse, 판정 firm·동작 종류 포함) → Approvals.ask(signal)
       ├ 로컬 카드 표시(기한 없음) ─────────────────┐
       └ RemoteApprovals: 정책 확인 ─┬ firm·강제 push·폴더 밖 쓰기·인프라: 폰에는 "데스크톱에서 확인"만
                                     └ 그 밖: 폰별 암호화 → approval.requested(expires_at) ─▶ 게이트웨이
                                                      ├ DB 저장(pending) → SQS → push-worker
                                                      └ SNS → APNs("승인 요청 1건") ─▶ 폰
 폰: 앱 열기 → 목록 조회 → 해독 → 승인/거절(서명: id·결정·version·기기 id·시각) ─▶ 게이트웨이
       └ 조건부 갱신(pending→decided, 먼저 온 답만 성공) ─▶ approval.decided(ack 까지 재전송) ─▶ PC(서명 검증)
 PC: 먼저 온 쪽으로 resolve. 로컬이 이기면 approval.resolved{outcome: local}
 오프라인·원격 기한 만료: 로컬 카드만 남음(거절로 처리하지 않음)
 앱 재시작: hello.live 에 없는 pending 은 서버가 취소
 훅이 SDK 에 의해 끊김: signal 로 양쪽 카드 닫음
 원격 대상: 권한 요청만(질문 카드 제외), 폰에서는 allow·deny 만
```

## 3. 원격 MCP(1.0 제외)

1.0 에는 없다(D10). 열 때의 조건은 게이트웨이안 §5-4: Streamable HTTP, MCP 규격의 OAuth 2.1·RFC 9728, 레포·도구 허용 목록, work 프로필 불가, 결과가 게이트웨이를 평문으로 지난다는 고지.

## 4. 신뢰 경계와 데이터

| 데이터 | 위치 | 서버로 나가나 |
|---|---|---|
| 소스·git 내용·비밀 파일 | PC | 1.0: 아니오. (원격 MCP 를 열면 호출 결과가 게이트웨이를 평문으로 지남) |
| 하루 기억·회의 노트·기억 DB·회사 장부 | PC | 아니오 |
| Claude 로그인·토큰·API 키 | PC(`CLAUDE_CONFIG_DIR`, `safeStorage`) | 아니오 |
| 승인 본문(명령어·경로) | PC·폰 | 암호문만 |
| 조직·계정·기기 공개키·푸시 토큰·승인 상태·감사 메타 | 서버 DB | 예 |

## 5. 배포 단위

| 단위 | 빌드 | 배포 |
|---|---|---|
| 데스크톱 | electron-builder(mac dmg·zip, win nsis), **mac 공증·Windows 서명(D12)** | GitHub Releases(현행) |
| 로컬 MCP 서버 | esbuild 번들(alias 방식) | 플러그인(공개 마켓플레이스 무료 + 사내용, D14)/`.mcp.json`. 데스크톱 설치본에 넣어 앱 실행 파일로 띄우는 것은 계획이고 미확인(`mcp-plugin-plan.md` §6, `asarUnpack` 필요할 수 있음) |
| 게이트웨이 | Gradle(Java 21) 컨테이너 | AWS ECS Fargate(구성도) |
| 모바일 | Flutter | TestFlight → App Store |

## 6. 1.0.0 포함/제외

| 포함 | 제외(1.0 이후) |
|---|---|
| 로컬 MCP 서버, BYOK 인증, 코드 서명, 게이트웨이(계정·기기·페어링·승인·탈퇴), 원격 승인, 모바일 승인 화면 | 원격 MCP 입구(D10), 팀 기능·SSO(D9), Android, 결제(만들지 않음, D13), 서버의 모델 호출, 새 에디터 |

## 7. AWS 구성도와의 차이

`architecture/rauha-1.0-aws-architecture.{svg,png,html}` 는 1판 기준 그림이다. 2판과 다른 점:
- 그림의 `mcpgateway: POST /v1/mcp` 와 "원격 MCP 클라이언트"(흐름 3)는 1.0 에서 빠진다(D10). 그림에 남기려면 "1.0 이후" 표시가 필요하다.
- 그림에는 BYOK·탈퇴·조직이 없다(서버 구성은 같으므로 구성도 자체는 그대로 써도 된다).
- 그 밖의 AWS 구성(ALB·ECS·RDS PostgreSQL·ElastiCache Valkey·SQS·SNS·서울 리전)은 2판과 맞는다. 푸시는 D7 에서 그림대로 SQS → push-worker → SNS → APNs 로 정했다. 단 그림은 확장형이다. 수익이 없으므로(D13) 1.0 은 인스턴스 하나 + RDS PostgreSQL 로 시작하고, ElastiCache Valkey 는 인스턴스가 둘이 될 때 넣는다(D15).
- 그림의 "GitHub / Apple 로그인 OAuth 인증(D4)"은 2판에서 외부 인가 서버(D11)가 맡는다. 게이트웨이는 토큰 검증만 한다.
