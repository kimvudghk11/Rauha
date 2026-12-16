# Rauha 재설계 계획안: MCP 기준 + Spring Boot 게이트웨이 + 데스크톱 재구성

2026-12-16 초안(1판) · 문서만 작성(구현·커밋 없음).
근거는 코드를 읽어 확인한 사실(§2)과 아직 정하지 않은 판단(§3)으로 나눴다. 직접 돌려 보지 못한 것은 "미확인"으로 적었다.
앞선 문서 `mcp-plugin-plan.md`(VS Code 확장에서 Rauha 도구 쓰기)와 이어진다. 이 문서는 그 위에 "서버 + 모바일"을 얹는 계획이다.

## 0. 한 줄 요약

- **MCP 서버를 둘로 나눈다.** (a) 사용자 PC에서 도는 **로컬 MCP 서버**(Node, stdio): git·파일·CI 같은 읽기 도구를 가진다. (b) 클라우드의 **Spring Boot 게이트웨이**: 인증, 기기 연결(터널), 승인 중계, 푸시, 원격 MCP 입구를 가진다.
- **에이전트 루프(Claude Agent SDK 호출)는 계속 사용자 PC에서 돈다.** 서버는 모델을 부르지 않고 구독 토큰도 만지지 않는다(§8).
- **데스크톱은 전면 재작성하지 않는다.** 도구를 인프로세스에서 로컬 MCP 서버로 빼고, 승인을 원격으로 낼 수 있는 어댑터를 붙인다. 화면(바닐라 TS 렌더러)과 IPC 약 220건은 그대로 둔다.
- **모바일(Flutter)은 승인 목록과 승인·거절 두 화면으로 시작한다.**
- 가장 먼저 정할 것은 §3의 D1(서버가 승인 내용을 볼 수 있는가)과 D2(로컬 도구를 서버에서 부르는 방식)다.

## 1. 목표와 범위

### 목표
1. Claude·GPT 같은 에디터 확장이 Rauha 도구를 **MCP 로 쓴다**(로컬 stdio, 그리고 원격 HTTP).
2. 데스크톱 앱이 Rauha 도구를 **같은 MCP 서버로** 쓴다(도구 구현이 한 벌).
3. 에이전트가 허락을 물을 때 **폰에서 승인·거절**한다(앱이 꺼져 있거나 자리를 비웠을 때).
4. 지금처럼 개인 PC 단독 사용도 **서버 없이 그대로** 된다(서버는 선택 기능).

### 범위 밖(이 문서에서 하지 않는 것)
- Rauha 의 오케스트레이션(BDD/TDD 흐름, 팀원 프롬프트) 변경.
- 서버가 모델을 호출하는 구조(§8 이유).
- 일반 사용자용 에디터(IDE)를 새로 만드는 일. 말씀하신 "전용 개발자용·일반용 에디터"는 이 문서 범위 밖이고, 필요하면 별도 문서로 쓴다.
- 결제·과금·팀 요금제.

## 2. 현황(코드로 확인한 사실)

기준 경로 `/Users/loword/Desktop/project/personal/Rauha`. 조사 방법은 파일 목록과 grep 이고, 열어 보지 않은 파일은 §11 에 모았다.

### 2-1. 구조
| 항목 | 사실 | 위치 |
|---|---|---|
| 워크스페이스 | yarn 4 workspaces: `core`, `desktop`, `cli`. Node 22 이상 | `package.json` |
| 데스크톱 | Electron 45.2.3, 앱 0.3.34. 렌더러는 **프레임워크 없는 바닐라 TS**(esbuild iife) | `desktop/package.json`, `scripts/build.mjs:36` |
| 탭 | chat, code, todo, docker, db, aws, records, git, commands, rules, extensions, interview, settings | `renderer/tabs.ts:16-33` |
| IPC | main 쪽 등록 약 220건(근사치), 이름 규칙 `도메인:동작`, `guardIpcMain` 으로 최상위 프레임만 허용 | `shared/ipc.ts:37`, `main/ipc-guard.ts:31` |
| IPC 검증 | zod 안 씀. `unknown` 으로 받아 DTO 메서드로 검증 | `shared/db-api.ts:342` |
| core | 컨텍스트 analysis, design, knowledge, memory, orchestration, profile, workspace, shared. 파일 약 348개 | `core/src/` |
| 테스트 | vitest. 스펙 desktop 343개, core 159개. E2E 러너는 없고 Electron 스모크 스크립트가 있음 | `vitest.config.ts`, `scripts/smoke-*.mjs` |
| 개발 규칙 | DDD(domain/application/infrastructure), 엔티티·DTO 메서드에 규칙, 서비스는 얇게, 테스트 이름은 한국어 규칙 문장 | `CLAUDE.md`, `docs/conventions/ddd-entity-dto.md` |

### 2-2. 에이전트 호출과 승인(재설계의 핵심 접점)
- SDK 호출은 core 에 있다: `agent-sdk-team-member.ts:316,377`(팀원), 보조 호출 6개(`agent-sdk-commit-draft`, `-resume-draft`, `-meeting-summary`, `-rule-parser`, `-plan-usage`, `-style-extract`).
- 옵션: `mcpServers: kits.servers`, `permissionMode: 'dontAsk'`, **`canUseTool` 은 안 쓴다**(`agent-sdk-team-member.ts:422-436`).
- 승인은 **PreToolUse 훅 → `Approvals.ask` 가 Promise 로 대기 → `IPC.approvals` 로 렌더러에 목록 전송 → `IPC.approvalAnswer` 로 답** 흐름이다(`core/.../tool-guard.ts:127-136,198`, `main/team/approvals.ts:31-65`, `main.ts:315,1937`). 결과는 `allow | allow-always | deny`.
- 따라서 **원격 승인을 붙일 곳은 `Approvals.ask` 하나**다. 훅과 도구 가드는 건드리지 않아도 된다.

### 2-3. 도구(MCP)
- 도구 17개가 `workspace-mcp.ts` 에 있고 `createSdkMcpServer` 인프로세스 서버로 뜬다. 그래서 VS Code 확장 같은 바깥 클라이언트가 붙지 못한다(`mcp-plugin-plan.md` §2-2).
- 같은 문서에서 **앱 없이 Node 만으로 도는 11개 읽기 도구**와 독립 stdio 서버(`@modelcontextprotocol/sdk` 1.32.2)를 직접 시험으로 확인했다. 앱 전용(할 일·기억·회사 장부·쓰기 3개)은 제외했다.
- 이 문서는 그 결과를 **데스크톱 자신도 쓰게** 확장한다.

### 2-4. 저장소와 계정
- 앱 데이터 `~/.rauha/desktop`(JSON·JSONL), 프로필별 `~/.rauha/profiles/<이름>/…`(기억은 `node:sqlite`, 회사 장부는 JSON), 설정 `~/.rauha/config.toml`(TOML).
- 계정 구분은 `CLAUDE_CONFIG_DIR` 로만 한다. 토큰은 읽지도 옮기지도 않는다(`CLAUDE.md`, `agent-sdk-plan-usage.ts:6`).
- DB 비밀번호·VPN 파일은 Electron `safeStorage` 로 잠가 저장한다.
- **현재 앱에는 서버로 보내는 코드가 없다.** work 프로필 기록은 PC 밖으로 안 나가게 설계돼 있다(`profile.ts:35`, `sync` 는 `aws|none`).

### 2-5. 배포
- electron-builder: mac dmg·zip, win nsis. mac 은 ad-hoc 서명·공증 없음, Windows 는 서명 안 함. 자동 업데이트는 electron-updater 가 아니라 GitHub Releases 조회 후 알림(`electron-builder.yml`, `shared/app-update.ts:3`).
- 모바일 관련 기존 코드·문서는 **없다**(`roadmap-all-in-one.md` 검색 0건).

## 3. 먼저 정할 결정(내 추천 포함)

| # | 결정 | 선택지 | 추천 | 이유 |
|---|---|---|---|---|
| D1 | 서버가 승인 내용(명령어·파일 경로)을 볼 수 있나 | (가) 서버가 평문 저장·표시 (나) **종단 간 암호화**: 데스크톱과 폰만 해독, 서버는 암호문과 메타데이터만 | **(나)** | 명령어에는 경로·토큰 조각이 섞일 수 있다. 서버가 못 보면 유출 시 피해와 책임 범위가 작다. 대가: 서버 쪽 검색·요약 불가, 키 관리(분실 시 재페어링) 필요 |
| D2 | 로컬 도구(git 등)를 원격 MCP 로 어떻게 제공하나 | (가) 서버로 레포를 올려 서버에서 실행 (나) **PC 의 로컬 MCP 서버를 서버 터널로 중계**(PC 가 켜져 있어야 함) (다) 로컬 도구는 원격 제공 안 함 | **(나)** | (가)는 소스 유출 위험이 가장 크고 work 프로필 원칙과 충돌. (다)는 "어디서든 에디터에서 쓰기"가 안 됨 |
| D3 | 서버 DB | PostgreSQL / MySQL | PostgreSQL(미확정) | 동시성·JSONB·알림에 무난. 사용자의 회사 스택이 MySQL 계열이면 맞출 수 있음 → **미확인(선호)** |
| D4 | 로그인 | GitHub / Google / Apple | GitHub + Apple | 개발자 대상은 GitHub, iOS 앱에 다른 소셜 로그인을 넣으면 Apple 로그인 요구가 붙을 수 있음(**App Store 심사 규정 확인 필요, 미확인**) |
| D5 | 원격 MCP 전송 방식 | stdio 만 / Streamable HTTP | Streamable HTTP | 서버 경유는 HTTP 가 필수. 에디터별 지원 범위는 **구현 전 확인 필요(미확인)** |
| D6 | 서버 프레임워크 | Spring MVC / WebFlux | **MVC + 가상 스레드**(Java 21) | WebSocket 연결이 많아도 코드가 단순. 실측은 없음 |
| D7 | 모바일 푸시 | FCM(양쪽 대행) / APNs 직접 | iOS 는 APNs(필요하면 FCM 경유) | 사용자 기기가 iPhone. Android 는 추후 |
| D8 | 데스크톱 재작성 범위 | 전면 재작성 / **단계적 이식** | 단계적 이식 | 화면 약 400개 shared 파일과 4790개 테스트(기록 시점 오래됨)를 버릴 이유가 없음 |

D1·D2 가 정해지기 전에는 §5-3(터널)과 §5-5(암호화)를 확정하지 않는다.

## 4. 목표 구조

```
[에디터: Claude Code/VS Code/Cursor 등]
      │ stdio                          │ HTTPS (Streamable HTTP, 토큰)
      ▼                                ▼
[로컬 MCP 서버 (Node, stdio)] ◀──터널──▶ [Spring Boot 게이트웨이]
  git·파일·CI·의존성 읽기 도구           인증 · 기기 · 터널 · 승인 중계 · 푸시 · 원격 MCP 입구
      ▲                                      │ WebSocket(암호문)         │ APNs/FCM
      │ 도구 호출                             ▼                           ▼
[데스크톱 (Electron)]                  [모바일 (Flutter)]  ◀── 푸시 ── (본문은 일반 문구)
  에이전트 루프(Agent SDK) · 화면
  Approvals → RemoteApprovals(어댑터)
```

### 구성 요소
| 요소 | 언어 | 역할 | 서버 없이 동작 |
|---|---|---|---|
| 로컬 MCP 서버 `rauha-mcp` | TS(Node 22) | 읽기 도구 11개, stdio. 데스크톱·에디터가 공유 | 된다 |
| 데스크톱 | TS + Electron | 화면, 에이전트 루프, 승인 UI, 터널 클라이언트 | 된다 |
| 게이트웨이 | Java 21 + Spring Boot | 인증, 기기·페어링, WebSocket 터널, 승인 중계, 푸시, 원격 MCP | 해당 없음 |
| 모바일 | Flutter | 승인 목록, 승인·거절, 푸시 수신 | 서버 필요 |

## 5. 게이트웨이(Spring Boot) 상세

### 5-1. 모듈(패키지)
모듈형 모놀리스로 시작한다. 쪼개는 건 병목이 실제로 보인 뒤다. 패키지는 DDD 를 따른다(Rauha 규칙과 맞춤).

| 모듈 | 책임 |
|---|---|
| `account` | 사용자, OAuth 로그인, 세션/토큰 발급 |
| `device` | 기기 등록(desktop·mobile), 공개키, 푸시 토큰, 폐기 |
| `pairing` | QR/코드 기반 페어링, 공개키 교환, 만료 |
| `tunnel` | 데스크톱 WebSocket 접속 관리, 요청-응답 상관(correlation), 연결 상태(presence) |
| `approval` | 승인 요청 저장(암호문), 상태 전이, 만료, 감사 기록 |
| `push` | APNs/FCM 발송, 실패 재시도, 토큰 정리 |
| `mcpgateway` | 원격 MCP 엔드포인트, 도구 목록 노출, 호출을 tunnel 로 전달 |
| `audit` | 로그인·페어링·승인·도구 호출 기록(내용 없이 메타만) |

### 5-2. 데이터 모델(초안, D3 확정 전)
| 테이블 | 주요 컬럼 |
|---|---|
| `user_account` | id, provider, provider_subject, created_at |
| `device` | id, user_id, kind(desktop/mobile), name, public_key, push_token, last_seen_at, revoked_at |
| `pairing` | id, user_id, code_hash, desktop_device_id, expires_at, consumed_at |
| `approval_request` | id, user_id, desktop_device_id, ciphertext, status(pending/allowed/allowed_always/denied/expired/canceled), expires_at, decided_device_id, decided_at, version |
| `mcp_client_token` | id, user_id, hash, scopes, last_used_at, revoked_at |
| `audit_log` | id, user_id, device_id, event, meta_json, at |

- 승인 상태 전이는 **조건부 갱신**(`WHERE status='pending'`, `version` 비교)으로 한 번만 성공시킨다. 먼저 온 답이 이기고, 이후 답은 409 와 현재 상태를 돌려준다.
- 만료는 서버 시계 기준. 데스크톱 쪽 대기 시간과 어긋나지 않게 `expires_at` 을 요청에 실어 보낸다.

### 5-3. API 초안
REST(JSON), 경로 접두사 `/v1`. 오류 형식은 한 가지로 통일한다(코드·메시지).

| 메서드 경로 | 용도 |
|---|---|
| `POST /v1/auth/oauth/{provider}/callback` | 로그인 완료, 토큰 발급 |
| `POST /v1/devices` | 기기 등록(공개키·푸시 토큰) |
| `DELETE /v1/devices/{id}` | 기기 폐기(터널·푸시 즉시 중단) |
| `POST /v1/pairings` / `POST /v1/pairings/{code}/claim` | 데스크톱이 코드 발급 → 폰이 확정 |
| `GET /v1/approvals?status=pending` | 폰 목록(암호문 포함) |
| `POST /v1/approvals/{id}/decision` | `allow|allow_always|deny`(+ 서명) |
| `GET /v1/tunnel` (WebSocket) | 데스크톱 상시 연결 |
| `POST /v1/mcp` | 원격 MCP(Streamable HTTP), `Authorization: Bearer <mcp_client_token>` |

WebSocket 메시지(데스크톱 ↔ 서버), 모두 `{type, id, ts, payload}`:
- 데스크톱 → 서버: `approval.requested`(암호문), `approval.canceled`, `tool.result`, `ping`
- 서버 → 데스크톱: `approval.decided`, `tool.call`(원격 MCP 가 부른 도구), `pong`, `device.revoked`
- 재접속 시 서버는 **아직 pending 인 항목과 그동안 내려진 결정**을 한 번 재전송한다(데스크톱이 오프라인이던 동안의 결정 유실 방지).

### 5-4. 원격 MCP 입구
- 서버가 노출하는 도구는 두 종류다. (a) **서버 자체 도구**: 승인 목록 조회 같은 것(내용은 암호문이라 제한적). (b) **PC 중계 도구**: 로컬 MCP 서버의 읽기 도구 11개를 `tool.call` 로 데스크톱에 전달하고 `tool.result` 를 받아 돌려준다.
- PC 가 오프라인이면 (b)는 명시적 오류("기기 오프라인")로 응답한다. 캐시하거나 추측해서 답하지 않는다.
- 원격 호출은 **읽기 도구 허용 목록만** 통과시킨다. 쓰기 도구(add_todo·remember·keep_rule)는 원격에 안 연다.
- 토큰 범위(scopes)로 레포·도구를 더 좁힐 수 있게 한다. 최소 범위는 1판에서는 "도구 이름 목록"까지만.
- Java 쪽 MCP 구현은 공식 Java SDK 나 Spring AI 의 MCP 서버 스타터가 후보다. **지원 버전·전송 방식은 구현 전에 확인해야 한다(미확인).**

### 5-5. 종단 간 암호화(D1 (나) 선택 시)
- 페어링 때 데스크톱·폰이 각자 키 쌍을 만들고 공개키만 서버를 거쳐 교환한다. 지문(짧은 코드)을 화면에서 사람이 대조해 중간자 공격을 막는다.
- 승인 본문은 공유 비밀로 암호화(AEAD)해 `ciphertext` 로 보낸다. 서버는 `id`, 상태, 시각, 기기 ID 만 안다.
- **푸시 알림 본문은 일반 문구**("승인 요청 1건")만 쓴다. 명령어·경로를 푸시에 넣지 않는다(푸시는 외부 서비스를 지난다).
- 키는 데스크톱 쪽은 `safeStorage`, 폰 쪽은 Keychain 에 둔다. 기기 폐기·분실은 §8 참고.
- 암호 알고리즘 선택(예: X25519 + ChaCha20-Poly1305)은 후보일 뿐이고 **라이브러리·플랫폼별 지원은 미확인**이다. 직접 구현하지 않고 검증된 라이브러리만 쓴다.

### 5-6. 보안·운영 요건
- 모든 통신 TLS. 토큰은 해시로 저장. 기기별 폐기 즉시 반영.
- 속도 제한: 로그인, 페어링 코드 시도, 승인 결정 API.
- 로그에 `ciphertext`·토큰·이메일을 남기지 않는다(마스킹).
- 헬스체크와 지표(연결 수, 승인 지연, 푸시 실패율). 배포 대상(ECS/그 외)은 **미정**이고 인프라는 AWS CLI 읽기 조회 후 정한다.

## 6. 데스크톱 재구성

원칙: **작게 바꿔 계속 돌게 한다.** 각 단계가 끝나도 앱은 서버 없이 지금처럼 동작해야 한다.

### 6-1. 단계
| 단계 | 변경 | 앱 동작 변화 |
|---|---|---|
| S1 | 로컬 MCP 서버 패키지(`packages/mcp-local`) 신설. 번들 alias 방식으로 읽기 도구 11개를 stdio 서버로 낸다(`mcp-plugin-plan.md` §2-3) | 없음(VS Code 확장에서 쓸 수 있게 됨) |
| S2 | 데스크톱이 도구를 **인프로세스 대신 로컬 MCP 서버로** 쓰게 한다. 인프로세스 경로는 설정으로 남겨 되돌릴 수 있게 한다 | 도구 결과는 같아야 함(회귀 비교 테스트) |
| S3 | `Approvals` 를 포트(인터페이스)로 올리고 `LocalApprovals`(현재 동작)와 `RemoteApprovals`(서버 중계) 구현을 둔다. 합성은 `compose.ts` | 서버 미설정이면 변화 없음 |
| S4 | `relay` 컨텍스트 신설(터널 클라이언트, 페어링, 암호화). 설정 탭에 "연결/기기" 추가 | 선택 기능 |
| S5 | 원격 MCP 의 `tool.call` 수신 → 로컬 MCP 서버 호출 → `tool.result` 응답 | 선택 기능 |

### 6-2. 바뀌는 파일(예상)
| 위치 | 변경 |
|---|---|
| `core/.../workspace-mcp.ts` | 처리 함수·입력 스펙을 export 하거나 `mcp-local` 로 이동. `WorkspaceFacts` 뒤 구현은 유지(`mcp-plugin-plan.md` §2-2) |
| `core/.../tool-guard.ts` | **변경 없음**. `PermissionAsker` 포트만 계속 사용 |
| `main/team/approvals.ts` | 인터페이스 분리. `LocalApprovals` 로 이름만 정리 |
| `main/team/compose.ts` | 설정에 따라 `LocalApprovals` 또는 `RemoteApprovals` 주입 |
| `core/src/relay/`(신규) | `domain`(Pairing, DeviceKey, ApprovalEnvelope), `application`(PairService, RelayService), `infrastructure`(WsTunnelClient, SafeStorageKeyStore) |
| `desktop/main/relay/`(신규) | `relay-ipc.ts`, 설정 IPC. `guardIpcMain` 규칙 준수 |
| `renderer/` 설정 탭 | 페어링 코드 표시, 기기 목록, 연결 상태 |
| `agent-sdk-*` 7개 | SDK 호출 자체는 **그대로**. MCP 서버 지정만 S2 에서 바뀜 |

### 6-3. `RemoteApprovals` 동작 규칙
1. `ask()` 가 호출되면 **로컬 화면에도 카드를 띄우고** 동시에 서버로 `approval.requested` 를 보낸다(둘 중 먼저 온 답이 이긴다).
2. 한쪽이 답하면 다른 쪽 카드는 닫는다. 서버에는 `approval.canceled`, 로컬에는 기존 목록 갱신.
3. 서버에 못 보냈거나(오프라인) 만료되면 **로컬 카드만 남긴다.** 원격이 안 된다고 승인 흐름이 멈추지 않는다.
4. `allow-always` 는 원격에서 허용하지 않는 것을 기본으로 한다(폰에서 영구 허용이 쉬우면 위험). 1판에서는 폰에서 `allow`/`deny` 만. **→ 사용자 확인 필요.**
5. 만료 시 결과는 `deny`(기존 대기 규칙과 같은지는 `approvals.ts` 를 열어 확인 필요, 미확인).

### 6-4. 하지 않는 것
- 렌더러를 React 등으로 갈아엎기, IPC 220건 정리, `main.ts`(2374줄) 분해. 요청 밖이고 위험만 크다. 필요하면 별도 계획으로.
- `electron-updater` 도입, 코드 서명·공증. 별도 과제(현재 ad-hoc 서명).

## 7. 모바일(Flutter)

- 범위: 로그인, 페어링(QR 스캔), 승인 목록, 상세, 승인·거절, 푸시 수신, 기기 폐기.
- 화면 2~3개. 상태관리는 가벼운 것 하나만 쓴다(선택은 구현 시 확정).
- 푸시를 눌러 앱이 열리면 **서버에서 목록을 다시 받아** 해독해 보여 준다(푸시에는 내용 없음).
- iOS 푸시는 APNs 인증서·키 설정과 실기기 검증이 필요하다. **앱이 꺼진 상태의 푸시는 시뮬레이터로 못 본다고 알려져 있으나 직접 확인하지 않았다(미확인).**
- Expo/네이티브 대안은 이미 논의했고 Flutter 로 가닥. 이 문서는 Flutter 를 전제로 한다.

## 8. 보안·프라이버시 원칙

1. **구독 토큰 비접촉.** 서버·모바일은 Claude 토큰을 모른다. 에이전트 루프는 PC 의 Claude Code 바이너리가 돌린다. `CLAUDE_CONFIG_DIR` 규칙 유지.
2. **서버는 모델을 부르지 않는다.** 서버가 구독으로 모델을 대신 부르는 구조는 약관 문제 소지가 있어 범위 밖(약관 해석은 **미확인**).
3. **work 프로필은 기본 서버 연결 꺼짐.** `profile.ts` 의 `sync` 값에 서버용 항목을 새로 추가하지 않고, 프로필별로 "원격 승인 사용" 스위치를 둔다. 기본 꺼짐.
4. **시크릿 정책 유지.** `.rauhaignore`(`loadSecretPolicy`)가 막는 파일 내용은 터널·원격 MCP 어느 쪽으로도 나가지 않는다. 로컬 MCP 서버가 같은 정책을 쓰는지 S1 에서 테스트로 증명한다.
5. **하루 기억·회의 노트·기억 DB 는 서버로 보내지 않는다.** 1판 전송 대상은 승인 요청뿐이다.
6. **기기 분실.** 폰 분실 시 웹/데스크톱에서 즉시 폐기, 이후 승인 결정은 거부. 키 재발급은 재페어링.
7. **원격 MCP 토큰 범위 최소화**, 읽기 도구 허용 목록만(§5-4).

## 9. 단계별 로드맵과 완료 기준

기간 추정은 쓰지 않는다. 순서와 "끝났다고 말할 조건"만 정한다.

| 단계 | 내용 | 완료 기준(실제로 돌려서 확인) |
|---|---|---|
| P0 | D1~D8 결정, 이 문서 2판 | 사용자 승인 |
| P1 | S1 로컬 MCP 서버 | 번들이 Node 만으로 실행. 시크릿 정책 테스트 통과. 에디터(VS Code 확장)에서 도구 호출 성공 |
| P2 | S2 데스크톱이 로컬 MCP 사용 | 같은 입력에서 인프로세스와 결과 동일(회귀 테스트). `yarn typecheck`·`yarn test` 통과 |
| P3 | 게이트웨이 뼈대: 로그인, 기기, 페어링, 승인 API | 로컬 도커(DB)로 통합 테스트 통과. 상태 전이 경쟁 테스트(동시 승인 2건 → 1건만 성공) |
| P4 | S3·S4 `RemoteApprovals` + 터널 | 가짜 게이트웨이 대상 vitest + 실제 게이트웨이 로컬 연결로 왕복 확인. 오프라인·재접속·만료 시나리오 |
| P5 | 모바일 승인 화면 + 푸시 | 실기기(iPhone)에서 앱 꺼진 상태 푸시 수신→승인→데스크톱 반영 |
| P6 | S5 원격 MCP 입구 | 외부 에디터 한 종류에서 원격 도구 호출. PC 오프라인 오류 확인 |
| P7 | 베타 | §10 점검표 통과 후 소수 공개 |

### 테스트 방침
- 게이트웨이: JUnit 5 + 로컬 도커 DB(Testcontainers 등, dev·stage·prod 접속 금지). 승인 상태 전이, 만료, 폐기, 중복 결정, 재접속 재전송을 우선 커버.
- 데스크톱: 규칙은 엔티티·DTO 메서드에 두고 한국어 규칙 문장 테스트(`ddd-entity-dto.md`). 가짜 터널 서버로 `RemoteApprovals` 시나리오 테스트.
- 계약: 메시지 스키마를 한 파일(JSON Schema 등)로 두고 서버·데스크톱·모바일이 같은 예제로 검증. 도구 선택은 **미확정**.
- 빌드·lint 통과와 테스트 통과는 따로 보고한다.

## 10. 베타 전 점검표
- [ ] 푸시 본문에 내용이 없다(샘플 10건 육안 확인).
- [ ] 서버 DB 덤프에서 평문 명령어가 검색되지 않는다.
- [ ] 기기 폐기 후 터널·푸시·원격 MCP 가 즉시 끊긴다.
- [ ] 서버 없이 데스크톱을 쓰는 경로가 회귀 없이 동작한다.
- [ ] 개인정보 처리방침·이용약관 초안(서버가 저장하는 항목 명시). 법률 검토는 별도.
- [ ] 홍보 글에 "서버는 내용을 볼 수 없다"를 쓰려면 위 항목을 근거로 둔다(과장 금지).

## 11. 위험과 미확인

### 위험
| 위험 | 영향 | 완화 |
|---|---|---|
| 종단 간 암호화 구현 실수 | 보안 사고, 신뢰 상실 | 직접 구현 금지, 검증된 라이브러리, 암호 전문가 리뷰 한 번 |
| 터널 연결 불안정(노트북 절전) | 원격 도구가 자주 오프라인 | 명시적 오류, 재접속 시 재전송, 오프라인 상태를 폰에 표시 |
| 승인이 폰에서 너무 쉬워 오승인 | 위험 명령 실행 | 위험도 높은 항목은 폰 승인 불가(데스크톱만) 옵션, `allow-always` 금지 |
| 1인 개발 범위 과다(서버+앱+모바일) | 미완성 | P1~P4 까지만 먼저 완결, 모바일·원격 MCP 는 뒤로 |
| 앱 심사(Apple) 거절 | 출시 지연 | 규정 사전 확인(D4), 심사용 데모 계정 |

### 미확인(이 문서가 확인하지 못한 것)
- 승인 카드를 그리는 렌더러 코드(`ask-card.ts`, `chat-view.ts`)와 `approvals.ts` 의 만료 처리: 열지 않음.
- Electron 앱이 로컬 포트를 열지 않는다는 점: grep 결과이고 실행 확인은 안 함.
- Java MCP SDK / Spring AI MCP 스타터의 현재 버전과 Streamable HTTP 지원: 확인 안 함.
- 각 에디터(Claude Code, Cursor, GPT 계열 확장)의 원격 MCP 지원·인증 방식: 확인 안 함.
- App Store 규정(Apple 로그인, 푸시), Claude 구독 약관의 서버 사용 관련 해석: 확인 안 함.
- 사용자의 DB 선호(D3), 배포 인프라, 도메인·인증서.
- 테스트 케이스 수 4790개는 `release-checklist.md:684` 기록값이고 지금 값은 모름.

## 12. 다음에 정할 것(사용자에게)
1. D1: 종단 간 암호화로 가는가(추천), 아니면 1판은 평문으로 단순하게 가는가.
2. D2: PC 중계 방식(추천)으로 원격 MCP 를 제공하는가, 1판에서는 빼는가.
3. D3: DB 선호(PostgreSQL/MySQL).
4. 모바일 승인에서 `allow-always` 를 막는가.
5. 먼저 P1(로컬 MCP 서버)만 구현 계획으로 내려 보낼까, P1~P4 를 한 묶음으로 볼까.
