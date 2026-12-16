# Rauha 재설계 계획안: MCP 기준 + Spring Boot 게이트웨이 + 데스크톱 재구성

2026-12-16 2판 · 문서만 작성(구현 없음). 1판(같은 날)을 사업용 기준으로 다시 검증해 고쳤다. 바뀐 점은 맨 끝 §13.
앞선 문서 `mcp-plugin-plan.md`(VS Code 확장에서 Rauha 도구 쓰기)와 이어진다. 그림과 한 장 요약은 `rauha-1.0-architecture.md`.

## 표기 규칙

문장 끝 꼬리표로 근거의 종류를 밝힌다. 꼬리표가 없는 문장은 이 문서의 설계·주장이다.

| 꼬리표 | 뜻 |
|---|---|
| [코드] | 이 저장소의 코드를 읽어 확인. 위치를 함께 적는다(2026-12-16 main `27997e1` 기준) |
| [실행] | 직접 돌려 확인. 어디서 어떻게 돌렸는지 적는다 |
| [공식] | 공식 문서 원문으로 확인. 출처를 §12 에 적는다 |
| [미확인] | 확인하지 못함. 확인 방법과 확인할 단계를 적는다 |
| [제안] | 결정 전 추천. §3 결정표에 대응 항목이 있다 |

## 0. 한 줄 요약

- **rauha 는 무료다.** 사용자에게 AI 비용도 도구 비용도 받지 않고, 수익은 rauha 바깥에서 낸다(D13, 사용자 결정). 그래서 서버 비용은 운영자가 모두 지며, 서버는 최소로 둔다(D15).
- **약관(§1-3):** 공식 문구상 제3자 제품이 구독 로그인·구독 한도를 제공하는 것은 "사전 승인" 대상이다(T2). rauha 는 무료이고, 수정하지 않은 Claude Code 실행 파일을 그대로 띄우며 토큰을 건드리지 않아 위험이 낮은 회색지대다. 구독 로그인은 기본으로 두고, 사용자 본인 API 키(BYOK)를 선택지로 더한다. Anthropic 에는 여유 있을 때 서면으로 묻는다(D0).
- **MCP 도구 구현은 한 벌, 실행 경로는 둘이다.** 앱 안(인프로세스)과 앱 밖(stdio 서버)이 같은 core 처리 함수를 부른다. 데스크톱이 자기 도구를 stdio 서버로 바꿔 부르지는 않는다(1판의 S2 삭제, §6).
- **에이전트 루프(Claude Agent SDK 호출)는 사용자 PC 에서만 돈다.** 서버는 모델을 부르지 않고 Claude 자격 증명을 다루지 않는다.
- **클라우드는 Spring Boot 게이트웨이 하나다.** 인증, 기기·페어링, 터널, 승인 중계, 푸시를 맡는다. 원격 MCP 입구는 1.0 에서 뺀다(D10).
- **모바일(Flutter)은 승인 목록과 승인·거절로 시작한다.** 승인 본문은 종단 간 암호화(E2E)라 서버가 읽지 못한다.

## 1. 목표, 범위, 사업 제약

### 1-1. 목표
1. 에디터(Claude Code CLI·VS Code 확장 등)에서 Rauha 읽기 도구를 **로컬 MCP(stdio)** 로 쓴다.
2. 데스크톱 앱과 로컬 MCP 서버의 **도구 구현이 한 벌**이다(같은 처리 함수, 같은 입력 검사, 같은 비밀 파일 정책).
3. 데스크톱이 켜져 있고 에이전트가 일하는 동안 사용자가 **자리를 비워도 폰에서 승인·거절**한다.
4. 개인 PC 단독 사용은 **서버 없이 지금처럼** 된다. 서버는 켜는 기능이다.

1판 목표 3의 "앱이 꺼져 있을 때"는 뺐다. 에이전트 루프가 데스크톱 프로세스 안에서 돌아서 앱이 꺼지거나 PC 가 잠들면 승인을 기다리는 요청 자체가 없다 [코드 `agent-sdk-team-member.ts:428-435`, `main/team/approvals.ts:38-44`].

### 1-2. 범위 밖
- Rauha 오케스트레이션(BDD/TDD 흐름, 팀원 프롬프트) 변경.
- 서버가 모델을 부르는 구조, 서버에서 에이전트 루프를 돌리는 구조(§1-3 약관 조건 때문).
- 원격 MCP 입구(1.0 이후, D10). 설계는 §5-4 에 남긴다.
- 새 에디터(IDE) 제작, Android, 결제 연동 구현(가격 원칙은 §1-3 에만 적는다).

### 1-3. 사업 제약: Anthropic 약관

원문은 §12 [A1]~[A8]. 아래 인용은 원문 그대로다(2026-12-16 다시 열람). 이 절은 법률 자문이 아니라 공식 문구를 보수적으로 읽은 설계 전제다. 공개 배포·홍보를 크게 넓히기 전에 Anthropic 서면 답(D0)을 받아 두는 것이 좋다.

| # | 원문 | rauha 에 주는 조건 |
|---|---|---|
| T1 | "Developers building products or services that interact with Claude's capabilities, including those using the Agent SDK, should use API key authentication through Claude Console or a supported cloud provider." [공식 A1] | 제품의 기본 인증 경로로 **사용자 본인의 API 키(BYOK)** 를 지원해야 한다. 지금 앱은 구독 로그인만 쓴다 [코드 `main/auth/claude-login.ts`] |
| T2 | "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users." [공식 A1] / "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK." [공식 A2, 같은 문장이 A7 quickstart 에도 있음] | **문구상 rauha 가 이 경우에 든다.** 배포하는 제품이고, Agent SDK 로 만든 에이전트가 사용자의 구독 사용 한도(rate limits)로 돈다. 본인 계정으로 로그인한다는 점, 로그인이 Anthropic 흐름이라는 점은 T4 를 지킬 뿐 이 문장을 피하지는 못한다. 이 문장은 유료·무료를 가리지 않는다. 다만 무료이고 공식 실행 파일 방식이라 실제 위험은 낮다(T3, 아래 선례). 위험이 남는 곳은 rauha 가 아니라 사용자의 Claude 계정이다(D0) |
| T3 | "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription" [공식 A1] | 사용자가 **수정하지 않은 Claude Code 실행 파일**에 Anthropic 흐름으로 직접 로그인하는 것은 허용 쪽 근거다. 지금 앱은 앱에 든 실행 파일의 `auth login` 을 띄우고 토큰을 읽지 않는다 [코드 `claude-login.ts` 클래스 주석]. 그러나 이 예외는 "사용자가 Claude Code 를 쓰는 것"을 막지 않는다는 뜻이고, A2·A7 은 "Agent SDK 로 만든 에이전트"를 콕 집어 승인 대상으로 둔다. 구체적인 문구가 일반 예외보다 우선한다고 읽는 것이 보수적이다. 반대쪽 근거도 있다. A3(2026-06-15 갱신)은 "Claude Agent SDK, claude -p, and third-party app usage still draw from your subscription limits" 라고 적어 제3자 앱이 구독으로 도는 것을 전제한다(허락이 아니라 과금 설명). **허용 근거로 단정하지 않되, rauha 가 낮은 위험 쪽에 있는 이유**로 본다 |
| T4 | "developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete through Anthropic's own flow." [공식 A1] | 서버·모바일·데스크톱 어디서도 Claude 토큰을 읽거나 옮기지 않는다. 이미 지킨다: 프로젝트로 넘기는 환경에서 `CLAUDE_CODE_OAUTH_TOKEN` 을 뺀다 [코드 `project-env.ts:1`], `.credentials.json` 은 비밀 파일로 막는다 [코드 `secret-policy.ts:19`] |
| T5 | "Customers may not pay for, resell, or intermediate Claude usage on their end users' behalf." [공식 A1] | rauha 는 사용자에게 돈을 받지 않으므로(D13) 이 조항에 걸릴 구조가 없다. 앞으로도 **Claude 사용량을 대신 내 주거나 묶어 파는 구조를 만들지 않는다.** 수익원을 정할 때(rauha 바깥) 이 조항을 다시 본다 |
| T6 | "The Claude Code binary must not be modified. … customers may not remove, disable, or restrict any authentication method built into it" / "preinstalling or running Claude Code in your products or services … requires agreeing to our Commercial Terms of Service" [공식 A1] | 앱이 Claude Code 실행 파일을 싣고 있으므로 [코드 `desktop/package.json` 의 `@anthropic-ai/claude-agent-sdk` 0.3.296, `electron-builder.yml:54,77` 이 플랫폼별 실행 파일 패키지를 `app.asar.unpacked` 로 복사] 상업 약관(Commercial Terms) 동의가 필요하다. 실행 파일을 고치거나 로그인 방법을 숨기지 않는다. BYOK 화면을 더해도 구독 로그인 방법을 실행 파일에서 없애는 것이 아니라 rauha 화면에서 어느 경로를 쓸지 고르는 것이다 |
| T7 | "Use of the Claude Agent SDK is governed by Anthropic's Commercial Terms of Service, including when you use it to power products and services that you make available to your own customers and end users" [공식 A2] | 위와 같다 |
| T8 | 이용 정책(Usage Policy, 2026-12-08 시행): "Resell, proxy, or otherwise provide access to Claude through unauthorized means, including services that route requests through consumer subscriptions" [공식 A6] | 소비자 구독으로 요청을 흘리는 서비스가 금지 예시로 명시됐다. 게이트웨이는 모델 요청을 절대 나르지 않는다(R2). 데스크톱은 요청을 서버로 흘리지 않고 사용자 PC 의 공식 실행 파일이 직접 Anthropic 에 보낸다. "unauthorized means" 에 드는지는 D0 문의에 넣는다 |
| T9 | 상업 약관 D.4: "Customer may not and must not attempt to (a) access the Services to build a competing product or service" … "except as expressly approved by Anthropic" [공식 A5, 2025-06-17 시행] | rauha 는 Agent SDK 의 원래 용도(에이전트 제품)지만, 코딩 에이전트 앱이라 Claude Code·Claude 데스크톱과 겹쳐 보일 수 있다. "경쟁 제품"의 범위를 D0 문의에 함께 넣는다. 홍보에서 "Claude Code 대체" 같은 표현을 쓰지 않는다(R3) |
| T10 | "you can't use the Claude Code or Anthropic names or logos as part of your own product, feature, or company name, in your own logo, or in a way that suggests Anthropic built, endorses, or is partnered with your product" [공식 A1] / 소비자 약관 12조: 사전 서면 허락 없이 이름·로고·상표 사용 금지 [공식 A4] | "Claude 로 동작합니다" 같은 사실 설명은 된다. 앱 화면의 Claude 로고(계정·모델 표시 아이콘 등), 기능 이름에 "Claude" 를 넣는 것은 출시 전 점검한다 [미확인: 화면 전수 점검 안 함] |
| T11 | 이용 정책 에이전트 항목: 사용자가 만들거나 배포한 에이전트도 이용 정책을 지킬 책임이 있다, 사람이 아닌 AI 와 상호작용하고 있음을 알려야 한다 [공식 A6, 요약] | 회의 비서처럼 rauha 에이전트가 제3자(회의 상대, 메시지 받는 사람)에게 말하거나 글을 보내는 기능은 AI 가 쓴 것임을 드러낸다 |
| T12 | 소비자 약관 3조 7항: API 키로 쓰거나 Anthropic 이 명시적으로 허락한 경우가 아니면 봇·스크립트 같은 자동 수단으로 서비스에 접근 금지 [공식 A4, 2025-10-08 시행] | 구독 계정으로 여러 팀원이 자동으로 도는 구조는 "명시적 허락"(D0 승인)이 있어야 소비자 약관과도 맞는다. API 키(BYOK)는 이 조항의 예외 그 자체다 |

참고: 사용자 **본인이** 자기 구독으로 Agent SDK·`claude -p` 를 쓰는 것은 허용되고 구독 한도에서 빠진다 [공식 A3, 2026-06-15 "변경 보류" 이후 그대로]. A1 도 광고된 한도가 "ordinary, individual usage of Claude Code and the Agent SDK" 를 전제한다고 적는다. 즉 **개발자 본인이 자기 PC 에서 rauha 를 돌리는 것**은 문제가 아니고, 문제는 **남에게 배포한 앱이 구독 로그인을 제공하는 것**이다. 2026-10-07 부터 Max·Ultra·Team 플랜에 월 API 크레딧이 포함되고, 연결한 Console 조직의 API 키로 Agent SDK 를 쓸 때 이 크레딧이 쓰인다 [공식 A3]. 즉 고가 플랜 사용자는 BYOK 로 바꿔도 추가 비용 부담이 줄어든다(온보딩 문구에 쓸 수 있다, 출시 직전 재확인).

선례(2차 자료, 참고만): 2026-01 Anthropic 직원이 "Third-party harnesses using Claude subscriptions … are prohibited by our Terms of Service" 라고 공개 발언했고, 2026-02 약관 페이지가 이를 명시하도록 고쳐졌다고 보도됐다 [2차 B1]. 구독으로 도는 제3자 도구 사용자 계정이 사전 통보 없이 제재됐다는 보도도 있다 [2차 B1·B2]. A1 의 "may do so without prior notice" 와 맞는다. 보도된 제재는 구독 토큰을 빼내 자기 하네스에 넣은 도구들이었고, 공식 실행 파일을 그대로 띄우는 GUI 앱이 막혔다는 보도는 찾지 못했다(2026-12-16 검색). 그래도 **제재가 오면 대상은 rauha 가 아니라 rauha 를 쓴 사용자의 Claude 계정**이라는 점이 가장 큰 위험이다.

이 표에서 나오는 설계 규칙:
- **R1.** 인증 경로는 두 가지다. (a) 구독 로그인(기본): 수정하지 않은 실행 파일의 `auth login`, 지금 그대로. (b) BYOK API 키(선택): 사용자가 Claude Console 키(또는 Bedrock 등 클라우드 자격 증명)를 넣는다. 키는 OS 보안 저장소(`safeStorage`)에 둔다. 로그인 화면에 한 줄로 알린다: 구독으로 쓰면 사용량이 본인 구독 한도에서 빠지고, 계정 정책이 걱정되거나 회사 PC 면 API 키를 쓸 수 있다. D0 답이 "불가"로 오면 (a) 를 끄는 빌드 설정을 미리 둔다.
- **R1a. BYOK 키가 사용자 프로젝트로 새면 안 된다.** 키가 샐 수 있는 길은 둘이다.
  - (가) **rauha 가 직접 띄우는 프로세스**(Docker·API 서버·git 등): `projectEnv` 로 만든 환경을 쓴다. 이 함수는 `process.env` 에서 `CLAUDE_CODE_OAUTH_TOKEN` 하나만 빼고 `ANTHROPIC_API_KEY` 는 "사용자 앱이 쓸 수 있어" 일부러 남긴다 [코드 `project-env.ts:1-2,8-12`, 호출처 `server-launch.ts:40`, `docker-run.ts:67` 등].
  - (나) **Claude 가 띄우는 Bash·테스트·개발 서버**: Claude Code 프로세스의 환경을 물려받는다. 그 환경은 SDK `env` 옵션이고 지금 `{ ...process.env, ...profile.agentEnv(home) }` 다 [코드 `compose.ts:256`]. `projectEnv` 를 거치지 않는다.
  - 규칙: 키를 **`process.env` 에 넣지 않는다.** 그러면 (가)는 처음부터 새지 않는다. (나)는 SDK `env` 에 키를 넣는 순간 Bash 가 물려받을 수 있으므로, Claude Code 의 `apiKeyHelper` 설정(키를 출력하는 명령)처럼 환경 변수를 쓰지 않는 전달 방식을 쓴다. 이 방식이 실제로 Bash 자식 프로세스에 키를 남기지 않는지, helper 명령 자체가 키를 노출하지 않는지는 P1 에서 `env` 출력과 프로세스 인자 확인으로 검증한다 [미확인].
  - 키를 받는 SDK 호출처는 모두 11곳이다: core `agent-sdk-*.ts` 9개, desktop `api/api-test-model.ts`, `connectors/sdk-connector-probe.ts` [코드]. 한 곳에서 환경을 만들어 모두 쓰게 한다.
- **R2.** 게이트웨이는 모델 호출·Claude 자격 증명·사용량 정산에 관여하지 않는다. API 에 그런 엔드포인트를 만들지 않는다.
- **R3.** 홍보 문구에 "Claude 무료로", "Claude 무제한", "구독 그대로 쓰기", "Claude Code 대체" 같은 표현을 쓰지 않는다. 제품·기능·로고에 Claude·Anthropic 이름이나 로고를 넣지 않는다(T10). 사실 설명("Claude 로 동작")만 쓴다.
- **R4.** 약관 원문은 자주 바뀐다(2026 년에만 01·02·04·06·10·12 월 변경 기록). 출시 전과 분기마다 §12 원문을 다시 열람해 이 절을 갱신하고, 열람일을 적는다.
- 사용량 과금 정책은 바뀐 적이 있다(2026-06-15 변경 보류, 2026-10-07 Max·Ultra·Team 에 API 크레딧 포함) [공식 A3]. 요금 관련 문구는 출시 직전에 원문을 다시 본다.

## 2. 현황(코드로 확인한 사실)

### 2-1. 구조
| 항목 | 사실 | 근거 |
|---|---|---|
| 워크스페이스 | yarn 4 workspaces `core`·`desktop`·`cli`, Node 22 이상 | [코드 `package.json`] |
| 데스크톱 | Electron 45.2.3, 앱 0.3.41. 렌더러는 프레임워크 없는 TS(esbuild) | [코드 `desktop/package.json`, `scripts/build.mjs`] |
| 탭 | `renderer/tabs.ts:16` 의 `TABS` 배열 | [코드] |
| IPC | main 쪽 등록 221건(`.handle(`·`ipcMain.on(` 개수 grep), 최상위 프레임만 받는 `guardIpcMain` | [코드 `shared/ipc.ts:37`, `main/ipc-guard.ts:31`] |
| IPC 검증 | zod 대신 `unknown` 으로 받아 DTO 메서드로 검증 | [코드 `shared/db-api.ts:342`] |
| 테스트 | vitest. spec 파일 desktop 345개, core 159개. 전체 실행 6646개 통과 기록(12-16) | [코드 파일 수], [CHANGELOG 12-16] |
| 개발 규칙 | DDD, 규칙은 엔티티·DTO 메서드, 서비스는 얇게, 한국어 규칙 문장 테스트 | [코드 `CLAUDE.md`, `docs/conventions/ddd-entity-dto.md`] |

### 2-2. 에이전트 호출과 승인(재설계의 핵심 접점)
- SDK 호출: 팀원 `agent-sdk-team-member.ts`, 보조 호출 8개(`blog-draft`·`commit-draft`·`interview`·`meeting-summary`·`plan-usage`·`resume-draft`·`rule-parser`·`style-extract`) [코드 `core/src/**/agent-sdk-*.ts`], desktop 의 `api/api-test-model.ts`·`connectors/sdk-connector-probe.ts` [코드]. 모두 11곳.
- 팀원 옵션: `mcpServers: kits.servers`, `permissionMode: 'dontAsk'`, `hooks.PreToolUse` 에 도구 가드. `canUseTool` 은 안 쓴다 [코드 `agent-sdk-team-member.ts:427-435`].
- 승인 흐름: PreToolUse 훅 → `options.ask(...)` 대기 → `Approvals.ask` 가 Promise 로 대기 → `IPC.approvals` 로 화면에 목록 → `IPC.approvalAnswer` 로 답 [코드 `tool-guard.ts:127-136,198`, `approvals.ts:38-44`, `main.ts:311-315,724,1937`]. 바탕화면 델피 대화창에서도 `once`·`deny` 로 답한다 [코드 `main.ts:2270`].
- `Approvals` 인스턴스는 `main.ts:311` 에서 만들고, `compose.ts` 는 `io.ask` 만 받는다 [코드 `compose.ts:258`].
- 훅은 SDK 가 넘기는 `signal` 을 쓰지 않고(`async (input) =>`) 매처 `timeout` 도 정하지 않았다 [코드 `tool-guard.ts:135`, `agent-sdk-team-member.ts:435`]. SDK 가 훅을 끊으면 카드가 주인 없이 남을 수 있다.
- **이름 주의.** 코드에서 "승인 카드(`ApprovalCard`)"는 질문 카드(`askCard`)의 한 종류인 설계·계획 승인이다 [코드 `approvals.ts:4`]. 도구 사용 허락은 `PermissionRequest`(`ask: null`)다. 이 문서는 도구 사용 허락을 **권한 요청**, `askCard` 를 **질문 카드**로 부른다.
- 위험 표지: 도구 가드가 정하는 것은 `ToolVerdict.firm`(강제 push 처럼 "시킨 일이어도 확인") [코드 `tool-risk.ts:10,260`]이고, 이 값은 `PermissionRequest` 에 실려 가지 않는다. `ask` 에 붙는 `risk` 는 운영 팀원이 Bash `description` 끝에 스스로 적는 선택 메모(`rauha-risk: {...}`)다 [코드 `infra-risk.dto.ts` 머리 주석]. 모델이 안 적으면 없다.
- 답의 종류: `allow` · `allow-always` · `deny(note)`. **`allow-always` 는 영구 허용이 아니다.** "이번 실행 동안 같은 도구·같은 명령은 다시 묻지 않는다" [코드 `tool-guard.ts:30-31,199`].
- **승인에는 기한이 없다.** `ask()` 는 답이 오거나 작업이 멈출 때까지 기다리고, 작업이 멈추면 거절로 닫힌다 [코드 `approvals.ts:38-44,77-86,103-107`]. 원격 승인은 기한이 필요하므로 새로 만들어야 한다(§6-3).
- 같은 `Approvals` 가 분석의 **질문 카드(`askCard`)** 도 받는다. 질문 카드는 `AbortSignal` 로 닫힌다 [코드 `approvals.ts:50-58`].
- `Approvals` 는 메모리에만 있다. 앱이 다시 시작되면 기다리던 요청은 사라진다 [코드 `approvals.ts:32`].
- 결론: 원격 승인을 붙일 곳은 `Approvals` 한 곳이고, 훅과 도구 가드는 바꾸지 않는다.

### 2-3. 도구(MCP)
- 도구 17개(읽기 14 + 앱에 쓰기 3)가 `workspace-mcp.ts` 에서 `createSdkMcpServer` 인프로세스 서버로 뜬다 [코드 `workspace-tools.ts` `WORKSPACE_TOOL_NAMES`, `workspace-mcp.ts:264`]. 바깥 클라이언트는 붙을 수 없다.
- 처리 함수 `workspaceToolHandlers`(`:82`)와 입력 스펙 `SPECS`(`:225`)가 SDK 를 import 하는 같은 파일에 있다 [코드 `workspace-mcp.ts:1`].
- 앱 밖에서 도는 읽기 도구는 11개다. 앱 전용 6개(`todo_list`·`past_work`·`company_notes` 와 쓰기 3개)는 앱 데이터를 쓰므로 뺀다. 11개를 번들해 Claude 실행 파일에 붙여 서브에이전트 호출까지 확인했다 [실행 `mcp-plugin-plan.md` §2-7, macOS].

### 2-4. 저장소와 계정
- 앱 데이터 `~/.rauha/desktop`, 프로필별 `~/.rauha/profiles/<이름>/…`, 설정 `~/.rauha/config.toml` [코드].
- 계정 구분은 `CLAUDE_CONFIG_DIR` 로만 한다 [코드 `claude-login.ts` `ClaudeLoginDeps.env` 주석, 저장소 `CLAUDE.md`].
- 프로필 동기화 대상은 `'aws' | 'none'` 이다 [코드 `profile/domain/profile.ts:4`]. work 프로필의 `sync: 'none'` 은 설정 기본값일 뿐이고 [코드 `profile-config.dto.ts:35`], "work" 는 이름이지 도메인 속성이 아니다. 그래서 "work 프로필은 서버 연결 불가" 같은 규칙을 지금 구조로는 강제할 수 없다. 프로필에 `serverAllowed` 같은 속성을 새로 둔다(§8-3).
- 지금 앱에는 rauha 서버로 보내는 코드가 없다. 업데이트 확인은 GitHub Releases API 조회다 [코드 `shared/app-update.ts:3`].

### 2-5. 배포
- electron-builder: mac dmg·zip, win nsis. mac 은 ad-hoc 서명·공증 없음, Windows 는 서명 없음 [코드 `electron-builder.yml`]. **공개 배포를 넓힐 때 막는 요인이다(§9 P1, D12).**
- 모바일 관련 코드·문서는 없다 [코드 grep].

## 3. 결정표

D0 과 D1 이 정해지기 전에는 §5-3(터널)과 §5-5(암호화)를 확정하지 않는다.

| # | 결정 | 선택지 | 추천 | 이유 |
|---|---|---|---|---|
| D0 | 구독 로그인 경로를 계속 쓰나 | (가) 유지 + BYOK 선택 (나) BYOK 만 | **(가)** | rauha 는 무료이고 공식 실행 파일 방식이라 위험이 낮다(§1-3 T2·T3). 문구상 승인 대상이므로 A1 이 안내하는 창구(contact sales)로 여유 있을 때 서면 문의하고, "불가" 답이면 (나)로 바꾼다. 질문: ① 사용자 PC 에서 도는 Agent SDK 데스크톱 앱이 사용자 본인 구독 로그인(Anthropic 흐름, 토큰 비접촉)을 제공해도 되나 ② 앱에 든 실행 파일 재서명(§9-1)이 "수정"인가 ③ 코딩 에이전트 앱이 D.4 "경쟁 제품"에 드나(T9) |
| D1 | 서버가 승인 본문(명령어·경로)을 볼 수 있나 | (가) 평문 (나) E2E | **(나)** | 명령어에 경로·비밀 조각이 섞일 수 있다. 서버가 못 보면 유출 때 피해와 책임이 작다. 대가: 서버 검색 불가, 키 분실 시 다시 페어링 |
| D2 | 원격 MCP 를 제공한다면 방식 | (가) 레포를 서버로 올려 실행 (나) PC 중계 (다) 제공 안 함 | **(나), 단 1.0 은 (다)** | (가)는 소스 유출 위험이 가장 크다. (나)는 결과가 서버를 평문으로 지나간다(§4-2) |
| D3 | 서버 DB | PostgreSQL / MySQL | PostgreSQL [제안] | JSONB·조건부 갱신·알림. 구성도(svg)도 RDS PostgreSQL 로 그렸다 |
| D4 | 로그인 | GitHub / Google / Apple | GitHub + Apple | 개발자 대상은 GitHub. iOS 앱에 다른 소셜 로그인만 있으면 4.8 심사에 걸릴 수 있다 [미확인 원문, §11] |
| D5 | 원격 MCP 전송·인증 | 고정 토큰 / OAuth 2.1 | **Streamable HTTP + OAuth 2.1** | MCP 규격이 HTTP 서버에 RFC 9728 과 OAuth 2.1 을 요구한다 [공식 M1] |
| D6 | 서버 프레임워크 | Spring MVC / WebFlux | MVC + 가상 스레드(Java 21) | 코드가 단순하다. Spring AI MCP 스타터도 WebMVC 판이 있다 [공식 S1]. 연결 수 실측은 없다 |
| D7 | 모바일 푸시 | APNs 직접 / SNS Mobile Push 경유 | **SNS 경유(APNs)** [제안] | 사용자 기기가 iPhone. 구성도(SQS → push-worker → SNS → APNs)와 맞춘다. SQS 는 승인 처리와 푸시 발송을 떼어 재시도·DLQ 를 맡는다. Android 를 더할 때 SNS 에 FCM 만 붙인다 |
| D8 | 데스크톱 재작성 범위 | 전면 / 단계적 | 단계적 | 테스트 6천여 개와 화면을 버릴 이유가 없다 |
| D9 | 첫 사용자 | 개인 개발자 / 회사 팀 | **개인 개발자, 팀 기능은 2단계** [제안] | 1인 개발로 직접 설치(self-host)·SSO 까지 1.0 에 넣기 어렵다. 대신 DB 에 조직 키를 처음부터 둔다(§5-2) |
| D10 | 원격 MCP 를 1.0 에 넣나 | 넣음 / 뺌 | **뺌** | 인증(OAuth 2.1)·범위 제한·평문 통과 문제를 1.0 에서 다 풀기 어렵다. 로컬 MCP 로 목표 1 은 채운다 |
| D11 | OAuth 인가 서버 | 직접(Spring Authorization Server) / 외부(Cognito 등) | 외부 [제안] | 로그인·토큰 발급을 직접 만들면 보안 부담이 크다. 원격 MCP(D10)를 열 때 같은 인가 서버를 쓴다 |
| D12 | 코드 서명 | 지금처럼 없음 / mac 공증 + Windows 서명 | **서명** | 서명 없이 공개 배포하면 설치 때 OS 경고가 떠서 처음 써 보는 사람이 막힌다. 1.0 필수. 세부는 §9-1. 인증서 비용은 운영자 부담(D15) |
| D13 | 무엇이 유료인가 | — | **없음. rauha 는 전부 무료** [사용자 결정 2026-12-16] | 수익은 AI 비용·도구 비용이 아닌 rauha 바깥에서 낸다. 결제·구독·라이선스 검사를 만들지 않는다. 수익원이 정해지면 그때 §1-3 T5·T9 를 다시 본다 |
| D14 | 로컬 MCP 플러그인 배포 | 사내 마켓플레이스만 / 공개 | **공개 마켓플레이스(무료) + 사내용은 같은 묶음** [제안] | `mcp-plugin-plan.md` 는 회사 사내 배포가 대상이다. 개인 개발자에게는 공개 GitHub 마켓플레이스로 같은 플러그인을 낸다. 무료라 결제와 엮이지 않는다 |
| D15 | 서버 비용(수익 없음) | 처음부터 확장형 / 최소 구성 후 확장 | **최소 구성** [제안] | D13 때문에 서버 비용은 사용자 수만큼 운영자 부담이 늘어난다. 원칙: ① 게이트웨이는 원격 승인을 켠 사람만 쓴다(기본 꺼짐, 목표 4). ② 1.0 은 인스턴스 하나 + 관리형 PostgreSQL 로 시작하고, Valkey(여러 인스턴스 간 알림)는 인스턴스가 둘이 될 때 넣는다. SQS·SNS 는 건당 과금이라 유지하되 월 사용량을 본다. ③ 월 비용 상한을 정하고, 넘으면 새 기기 연결을 멈추는 스위치를 둔다. ④ 보존 기간을 짧게 해 DB 를 작게 유지한다. 사용자 1명당 월 비용 추정은 [미확인], P0 에서 AWS 요금 계산기로 낸다. 구성도(svg)는 확장형이라 1.0 과 다르다(`rauha-1.0-architecture.md` §7) |

## 4. 목표 구조

```
[에디터: Claude Code CLI · VS Code 확장]
      │ stdio
      ▼
[로컬 MCP 서버 rauha-mcp]  ── 같은 core 처리 함수 ──  [데스크톱 인프로세스 MCP]
  읽기 도구 11개                                       도구 17개(앱 전용 포함)
                                                          │
                                [데스크톱 (Electron)]  ◀──┘
                                  에이전트 루프(Agent SDK) · 화면
                                  Approvals ─ LocalApprovals(기본) / RemoteApprovals(선택)
                                          │ WSS(승인은 암호문)
                                          ▼
                                [Spring Boot 게이트웨이] ── APNs ──▶ [모바일 Flutter]
                                  계정 · 기기 · 페어링 · 터널 · 승인 · 푸시 · 감사
```

### 4-1. 구성 요소
| 요소 | 언어 | 역할 | 서버 없이 |
|---|---|---|---|
| 로컬 MCP 서버 `rauha-mcp` | TS(Node 22 또는 Electron 의 Node 모드) | 읽기 도구 11개, stdio | 된다 |
| 데스크톱 | TS + Electron | 화면, 에이전트 루프, 승인 화면, 터널 클라이언트 | 된다 |
| 게이트웨이 | Java 21 + Spring Boot | 인증, 기기·페어링, WebSocket 터널, 승인 중계, 푸시, 감사 | 해당 없음 |
| 모바일 | Flutter | 로그인, 페어링, 승인 목록, 승인·거절, 푸시 | 서버 필요 |

### 4-2. 신뢰 경계와 데이터
| 데이터 | 있는 곳 | 서버로 나가나 |
|---|---|---|
| 소스·git 내용·비밀 파일 | PC | 1.0: 아니오. 원격 MCP(D10)를 열면 호출 결과가 **게이트웨이를 평문으로 지난다**(TLS 는 구간 암호화일 뿐). 외부 에디터는 페어링 키가 없어 E2E 로 감쌀 수 없다 |
| 하루 기억·회의 노트·기억 DB·회사 장부 | PC | 아니오 |
| Claude 로그인·토큰·API 키 | PC(`CLAUDE_CONFIG_DIR`, `safeStorage`) | 아니오(§1-3 T4) |
| 승인 본문(도구 이름·명령어·경로·이유) | PC·폰 | 암호문만 |
| 승인 메타(id·상태·시각·기기 id) | 서버 DB | 예 |
| 계정·기기 공개키·푸시 토큰·감사 메타 | 서버 DB | 예 |

"서버는 내용을 볼 수 없다"는 홍보 문구는 **원격 MCP 를 켜지 않은 경우에만** 참이다. 원격 MCP 를 열 때 이 문구를 고친다.

## 5. 게이트웨이(Spring Boot) 상세

### 5-1. 모듈
모듈형 모놀리스로 시작한다. 패키지는 DDD(`domain/application/infrastructure`)를 따른다.

| 모듈 | 책임 |
|---|---|
| `account` | 사용자, 조직(§5-2), OAuth 로그인, 세션·토큰, 탈퇴 |
| `device` | 기기 등록(desktop·mobile), 공개키, 푸시 토큰, 폐기 |
| `pairing` | 페어링 코드·QR, 공개키 교환, 지문 대조, 만료 |
| `tunnel` | 데스크톱 WebSocket, 연결 상태(presence), 재접속 재전송, 프로토콜 버전 |
| `approval` | 승인 요청(암호문), 상태 전이, 만료, 감사 |
| `push` | APNs 발송, 재시도, 무효 토큰 정리 |
| `audit` | 로그인·페어링·승인·폐기 기록(내용 없이 메타만) |
| `mcpgateway` | (1.0 제외, D10) 원격 MCP 입구 |

### 5-2. 데이터 모델(초안)
| 테이블 | 주요 컬럼 |
|---|---|
| `organization` | id, kind(personal/team), created_at. 개인 가입 때 personal 조직 하나를 만든다 |
| `user_account` | id, organization_id, idp_subject(인가 서버의 사용자 id), created_at, deleted_at |
| `device` | id, user_id, kind, name, sign_public_key, box_public_key, push_token, last_seen_at, revoked_at, protocol_version |
| `pairing` | id, user_id, code_hash, desktop_device_id, expires_at, consumed_at, attempts |
| `approval_request` | id, user_id, desktop_device_id, status, decision, expires_at, decided_device_id, decided_at, outcome(local/remote), cancel_reason, version |
| `approval_envelope` | approval_id, recipient_device_id, ciphertext. **받는 폰마다 한 줄**(폰이 여러 대일 수 있음) |
| `audit_log` | id, organization_id, user_id, device_id, event, meta_json, at |

- 조직 키(`organization_id`)를 1.0 부터 둔다. 팀 기능(D9 2단계)에서 테이블을 다시 나누지 않기 위해서다. 1.0 화면에는 조직이 보이지 않는다.
- 승인 상태: `pending → decided | expired | canceled`, `decided` 의 결정은 `decision`(allow/deny) 칸에 둔다(상태 기계는 §5-3). 전이는 **조건부 갱신**(`WHERE status='pending' AND version=?`)으로 한 번만 성공한다. 늦게 온 답은 409 와 현재 상태를 받는다. `allowed_always` 는 1.0 에 없다(§6-3 4번).
- 만료는 서버 시계 기준. 데스크톱이 요청에 `expires_at` 을 싣고 서버는 최대값(예: 30분)을 넘으면 줄인다. 값은 구현 때 정한다.
- 탈퇴: `user_account.deleted_at` 기록 후 기기 폐기·푸시 토큰 삭제·승인 암호문 삭제를 한 트랜잭션으로. 감사 로그는 개인 식별자를 지운 형태로 보존 기간만 남긴다.

**보존 기간(값은 [제안], 처리방침과 함께 확정)**

| 데이터 | 지우는 때 |
|---|---|
| `approval_envelope`(암호문) | 결정·만료·취소 즉시. 폰 키가 나중에 새도 지난 요청을 풀 수 없게 한다 |
| `approval_request`(메타) | 90일 |
| `pairing` | 사용·만료 후 1일 |
| `device.push_token` | 기기 폐기 즉시, APNs 가 무효라고 답하면 즉시 |
| `audit_log` | 1년, 탈퇴 시 개인 식별자 제거 |
| 백업 | RDS 자동 백업 보존 기간(예: 7일)이 지나면 백업에서도 사라진다. 처리방침에 "삭제 후 최대 N일 백업에 남음"을 적는다 |

### 5-3. API 초안
REST(JSON), 접두사 `/v1`, 오류 형식 하나(`code`·`message`·`requestId`).

**로그인(D11 외부 인가 서버 기준).** GitHub·Apple 로그인은 인가 서버가 처리하고, 게이트웨이는 인가 서버가 발급한 액세스 토큰(JWT)을 검증하는 리소스 서버다. 그래서 게이트웨이에 OAuth 콜백 경로가 없다.
- 데스크톱: 시스템 브라우저 + Authorization Code + PKCE. 돌아오는 주소는 사용자 지정 URL 스킴(`rauha://auth/callback`)이다. 로컬 포트를 열지 않는다(루프백 방식은 쓰지 않음). Electron 의 프로토콜 등록과 Windows·mac 동작은 P2 에서 확인 [미확인].
- 모바일: `ASWebAuthenticationSession` + PKCE.
- 토큰: 액세스 토큰은 짧게(예: 15분), 리프레시 토큰은 쓸 때마다 바꾼다(rotation). 리프레시 토큰은 데스크톱 `safeStorage`, 폰 Keychain. 기기 폐기 시 그 기기의 리프레시 토큰을 폐기한다.
- 첫 로그인 때 게이트웨이가 `idp_subject` 로 `user_account` 와 personal `organization` 을 만든다.

| 메서드 경로 | 용도 |
|---|---|
| `GET /v1/me` | 내 계정 |
| `DELETE /v1/me` | 탈퇴(§5-2) |
| `POST /v1/devices` · `DELETE /v1/devices/{id}` | 기기 등록 · 폐기(터널·푸시 즉시 중단) |
| `POST /v1/pairings` · `POST /v1/pairings/{code}/claim` | 데스크톱이 코드 발급 → 폰이 확정 |
| `GET /v1/approvals?status=pending` | 폰 목록(암호문) |
| `POST /v1/approvals/{id}/decision` | `allow` · `deny`(+ `version`, 기기 서명) |
| `GET /v1/tunnel` (WebSocket) | 데스크톱 상시 연결 |

WebSocket 메시지는 `{v, type, id, ts, payload}`. `v` 는 프로토콜 버전이다.
- 데스크톱 → 서버: `hello{v, deviceId, live:[approvalId…]}`, `approval.requested`(받는 폰별 암호문, `expires_at`), `approval.resolved{approvalId, outcome}`, `ack{id}`, `ping`
- 서버 → 데스크톱: `hello.ok{v}` 또는 `hello.reject{minV}`, `approval.decided`(폰 서명 포함), `ack{id}`, `pong`, `device.revoked`
- 서버가 모르는 `v` 면 연결을 거절하고 최소 버전을 알린다. 데스크톱은 업데이트 안내를 띄운다.

**원격 승인 상태 기계(서버 기준)**

```
             approval.requested
 (없음) ───────────────────────▶ pending
 pending ── 폰 decision(조건부 갱신 성공) ──▶ decided ── approval.decided 전송, ack 까지 재전송
 pending ── approval.resolved(outcome=local) ──▶ canceled(로컬이 먼저 답함)
 pending ── expires_at 지남 ──▶ expired
 pending ── hello.live 에 없음(데스크톱 재시작) ──▶ canceled(reason=desktop_restarted)
 decided·canceled·expired ── 암호문 즉시 삭제(§5-2)
```

- **전달 보장은 ack 기준이다.** `approval.decided` 와 `approval.requested` 는 받는 쪽 `ack` 가 올 때까지 재접속마다 다시 보낸다. 받는 쪽은 `id` 로 중복을 버린다.
- **데스크톱 재시작.** `Approvals` 는 메모리에만 있어 재시작하면 기다리던 요청이 사라진다(§2-2). 데스크톱은 `hello.live` 에 지금 살아 있는 요청 id 를 싣고, 서버는 거기 없는 pending 을 취소해 폰 목록에서 지운다.
- **로컬이 먼저 답한 경우.** 데스크톱이 `approval.resolved{outcome: local}` 을 보내 서버 상태를 canceled 로 바꾼다. 그 뒤 폰의 결정은 409 를 받는다. 감사 기록의 결과는 실제로 이긴 쪽과 같다.
- **서버가 결정을 저장한 뒤 데스크톱에 닿기 전에 로컬이 답한 경우.** 데스크톱은 이미 끝난 요청의 `approval.decided` 를 무시하고 `approval.resolved{outcome: local}` 을 보낸다. 서버는 상태를 `decided` 로 두되 `outcome=local` 로 고쳐 기록한다(폰 결정은 쓰이지 않음).

### 5-4. 원격 MCP 입구(1.0 제외, 열 때의 조건)
D10 으로 1.0 에서 뺀다. 열 때 지켜야 할 조건을 미리 적는다.
- 전송은 Streamable HTTP. 서버는 잘못된 `Origin` 헤더에 403 으로 답해야 한다 [공식 M2].
- 인증은 MCP 규격을 따른다: 서버는 OAuth 2.0 Protected Resource Metadata(RFC 9728)를 구현하고, 인가 서버는 OAuth 2.1 을 구현하며, 토큰을 URL 쿼리에 넣지 않는다. 클라이언트는 RFC 8707 Resource Indicator 를 쓴다. 클라이언트 등록은 Client ID Metadata Documents 를 지원한다(Dynamic Client Registration 은 하위 호환용으로 남아 있음) [공식 M1]. 1판의 "고정 Bearer 토큰"만으로는 규격을 따르는 클라이언트가 붙지 못한다.
- Spring AI MCP 서버 스타터는 Streamable HTTP 를 지원하고 안정판은 2.0.x 다. 2.1 스냅숏 문서는 프로토콜 설정을 안 하면 폐기 예정인 SSE 로 돈다고 적고 있어 `spring.ai.mcp.server.protocol=STREAMABLE` 을 명시한다. HTTP MCP 엔드포인트는 기본으로 인증이 없으니 Spring Security 를 직접 붙인다 [공식 S1].
- 범위는 **레포 허용 목록 + 도구 허용 목록**. 도구 이름만 막으면 `search_repos` 하나로 모든 레포를 읽는다.
- 결과 크기 상한, 호출 속도 제한, 호출 감사(도구 이름·레포·크기, 내용 없음).
- work 프로필은 원격 MCP 를 켤 수 없다(스위치 자체를 숨김).
- PC 가 오프라인이면 "기기 오프라인" 오류. 캐시하거나 추측해 답하지 않는다.

### 5-5. 종단 간 암호화(D1 (나))
- 페어링 때 데스크톱·폰이 각자 키 쌍을 만들고 공개키만 서버를 거쳐 교환한다. 짧은 지문을 두 화면에 띄워 사람이 대조한다(중간자 차단).
- 승인 본문은 **받는 폰마다** 그 폰의 공개키로 AEAD 암호화해 `approval_envelope` 로 보낸다(폰이 여러 대면 여러 줄).
- 결정은 폰 서명 키로 서명하고 데스크톱이 검증한다. 서명하는 내용은 `{approvalId, decision, version, desktopDeviceId, phoneDeviceId, decidedAt}` 전부다. 데스크톱은 (1) 자기가 보낸 요청 id 인지, (2) 자기 기기 id 인지, (3) 이미 처리한 id 가 아닌지, (4) 페어링된 폰 키인지를 확인한다. 이렇게 해야 서버가 다른 요청의 서명된 allow 를 다시 쓰거나(재전송 공격) 다른 PC 로 돌리지 못한다.
- 폰 추가·교체: 새 폰도 데스크톱과 다시 페어링한다(이미 페어링된 폰이 새 폰을 승인하는 방식은 1.0 에 없음). 키 교체는 다시 페어링으로 한다.
- 지문은 양쪽 공개키를 해시한 값의 앞부분을 6자리 숫자 두 묶음으로 보여 준다(길이는 [제안]).
- 푸시 본문은 일반 문구("승인 요청 1건")만. 명령어·경로를 넣지 않는다.
- 키 보관: 데스크톱 `safeStorage`, 폰 Keychain. 분실·폐기는 §8.
- 알고리즘(예: X25519 + XChaCha20-Poly1305 + Ed25519)은 후보다. 직접 구현하지 않고 Dart·TS 양쪽에 검증된 라이브러리가 있는 조합을 고른다 [미확인, P4 시작 전 확인].

### 5-6. 보안·운영 요건
- 모든 통신 TLS. 토큰은 해시로 저장. 기기 폐기 즉시 반영.
- 속도 제한: 로그인, 페어링 코드 시도(코드당 시도 횟수 `attempts` 상한), 승인 결정.
- 로그에 `ciphertext`·토큰·이메일을 남기지 않는다.
- 지표: 연결 수, 승인 왕복 시간, 푸시 실패율, 재접속 횟수. 알림은 지표 기준으로.
- 배포는 `rauha-1.0-architecture.md` 의 AWS 구성(ECS Fargate, RDS PostgreSQL, ElastiCache Valkey, SQS·SNS). 태스크가 2개 이상이면 WebSocket 을 쥔 태스크로 결정을 넘기는 pub/sub 이 필요해 Valkey 를 둔다.
- **결정은 DB 에 먼저 쓰고 pub/sub 은 알림일 뿐이다.** Valkey 가 죽거나 메시지를 잃어도 결정은 DB 에 있고, 데스크톱이 재접속하거나 아래 주기 조회 때 받는다. 늦어질 수는 있어도 잃지 않는다.
- **데스크톱 쪽 장애 대응.** 연결이 끊기면 지수 백오프 + 무작위 지연(예: 1초 → 최대 60초)으로 재접속한다. 열린 원격 요청이 있는 동안은 WebSocket 과 별도로 REST 로 30초마다 상태를 조회한다(값은 [제안]). 게이트웨이가 죽어도 로컬 카드는 그대로라 일은 멈추지 않는다(§6-3 3번).
- **목표(SLO, [제안]).** 게이트웨이 가용성 월 99.5%, 폰 결정 → 데스크톱 반영 p95 3초 이내(둘 다 연결된 상태). 베타 지표로 다시 정한다.
- 백업: RDS 자동 백업 + 복구 시험을 분기마다 한 번. 복구 목표는 구현 때 정한다.

## 6. 데스크톱 재구성

원칙: **작게 바꿔 계속 돌게 한다.** 각 단계가 끝나도 앱은 서버 없이 지금처럼 동작한다.

### 6-1. 단계
| 단계 | 변경 | 앱 동작 변화 |
|---|---|---|
| S1 | core 처리 함수·스펙을 SDK 와 무관한 파일로 분리하고, 데스크톱에 stdio 진입점 `packages/desktop/src/mcp/server.ts` 와 번들을 더한다(`mcp-plugin-plan.md` §3-1) | 없음(에디터에서 쓸 수 있게 됨) |
| S1b | 인증 경로에 BYOK API 키 추가(§1-3 R1), 키를 프로젝트 환경에서 빼기(R1a) | 첫 실행·설정에 키 입력 칸 |
| S3a | 권한 요청에 가드 판정을 싣는다: `PermissionRequest` 에 `firm` 과 동작 종류(강제 push·작업 폴더 밖 쓰기·인프라 등)를 더한다. 훅이 SDK `signal` 을 받아 끊기면 카드를 닫게 하고, 매처 `timeout` 을 명시한다 | 없음(로컬 화면은 같은 카드) |
| S3 | `Approvals` 를 포트로 올리고 `LocalApprovals`(지금 동작)와 `RemoteApprovals`(서버 중계)를 둔다. 인스턴스는 지금처럼 `main.ts:311` 에서 만들되 설정에 따라 둘 중 하나를 고른다 | 서버를 안 켜면 변화 없음 |
| S4 | `relay` 컨텍스트(터널 클라이언트, 페어링, 암호화). 설정에 "연결·기기" 칸 | 켜는 기능 |

1판의 S2(데스크톱이 자기 도구를 로컬 MCP 서버 프로세스로 부르기)는 뺐다. 이유:
1. stdio 서버로 빠지는 것은 11개뿐이고 앱 전용 6개는 인프로세스에 남는다. 서버를 두 개 붙이고 도구 이름·안내 프롬프트(`workspaceGuide`)를 바꿔야 한다.
2. "도구 구현 한 벌"은 S1 의 코드 공유로 이미 채워진다. 같은 처리 함수를 두 실행 경로가 부른다.
3. 원격 MCP(D10)를 열 때도 데스크톱이 같은 처리 함수를 직접 부르면 된다. 프로세스를 하나 더 거칠 이유가 없다.

1판의 S5(원격 MCP 중계)는 D10 과 함께 1.0 뒤로 미룬다.

### 6-2. 바뀌는 파일(예상)
| 위치 | 변경 |
|---|---|
| `core/.../workspace-mcp.ts` | 처리 함수·스펙을 `workspace-handlers.ts` 로 옮기고 서버 조립만 남김 |
| `core/.../tool-guard.ts` | 판정 로직은 그대로. `ask` 에 `firm`·동작 종류를 넘기고, 훅의 `signal` 을 `ask` 까지 전달(S3a) |
| `core/.../agent-sdk-team-member.ts` | PreToolUse 매처에 `timeout` 명시(S3a) |
| `main/team/approvals.ts` | 포트 분리, 지금 클래스는 `LocalApprovals`. `ask` 가 `AbortSignal` 을 받음 |
| `main/main.ts` | `:311` 에서 설정에 따라 `LocalApprovals` 또는 `RemoteApprovals` 생성. 델피 대화창 답(`:2270`)도 같은 포트로 |
| `main/team/compose.ts` | SDK `env` 를 만드는 곳(`:256`). BYOK 전달 방식 반영(R1a) |
| `core/src/relay/`(신규) | `domain`(Pairing, DeviceKey, ApprovalEnvelope, RemoteApprovalPolicy), `application`(PairService, RelayService), `infrastructure`(WsTunnelClient, SafeStorageKeyStore) |
| `desktop/main/relay/`(신규) | 설정 IPC. `guardIpcMain` 규칙 준수 |
| `main/auth/` | BYOK 키 저장·검증, SDK 환경 변수로 넘기기 |
| SDK 호출처 11곳(core `agent-sdk-*` 9개 + desktop 2개) | SDK 호출은 그대로. 인증 환경을 한 곳에서 받음(R1a) |
| `core/src/profile/` | 프로필에 `serverAllowed` 속성 추가(기본값: personal 참, work 거짓). 원격 승인·원격 MCP 스위치는 이 속성이 참일 때만 켤 수 있음 |

### 6-3. `RemoteApprovals` 동작 규칙
1. `ask()` 가 불리면 **로컬 카드를 띄우고 동시에** 서버로 `approval.requested` 를 보낸다. 먼저 온 답이 이긴다.
2. 한쪽이 답하면 다른 쪽을 닫는다(로컬이 이기면 서버에 `approval.resolved{outcome: local}`, 원격이 이기면 로컬 목록 갱신). 경합 처리는 §5-3 상태 기계.
3. 서버로 못 보냈거나(오프라인) 원격 기한이 지나면 **로컬 카드만 남긴다.** 원격 기한 만료는 거절이 아니다. 로컬 대기는 지금처럼 기한이 없다.
4. 폰에서는 `allow`·`deny` 만 받는다. `allow-always` 는 이번 실행 동안 같은 명령을 다시 묻지 않게 하는 것이라 [코드 `tool-guard.ts:30`] 영구 허용만큼 위험하지는 않지만, 폰의 작은 화면에서 명령 전체를 확인하기 어려워 1.0 에서는 뺀다.
5. **폰 승인을 막는 기준은 가드 판정이다.** `firm` 이 붙었거나 동작 종류가 강제 push·작업 폴더 밖 쓰기·인프라 변경이면 폰에는 "데스크톱에서 확인 필요"만 보내고 폰 승인을 막는다(S3a 로 실어 보낸 값). 운영 팀원이 스스로 적는 `risk` 메모는 화면 설명에만 쓰고 기준으로 쓰지 않는다. 모델이 안 적으면 없기 때문이다(§2-2).
6. 원격 대상은 **권한 요청(`PermissionRequest`)만**이다. 질문 카드(`askCard`: 방향 고르기, 설계·계획 승인)는 1.0 에서 원격으로 보내지 않는다.
7. 작업이 멈추면 원격 요청도 `approval.resolved{outcome: local}` 로 닫는다(`closeJob` 과 같은 때). 앱 재시작은 §5-3 의 `hello.live` 로 처리한다.
8. 규칙(3·4·5·6)은 `RemoteApprovalPolicy` 값 객체의 메서드에 두고 한국어 규칙 문장 테스트로 고정한다.

**훅 대기 한도.** 폰 승인은 몇 분에서 몇 시간 걸릴 수 있다. 지금 훅은 SDK 가 넘기는 `signal` 을 쓰지 않고 매처 `timeout` 도 정하지 않았다(§2-2). 그래서 두 가지를 한다.
- S3a 에서 `signal` 을 `ask` 까지 전달해, SDK 가 훅을 끊으면 로컬·원격 카드를 닫고 서버에 `approval.resolved` 를 보낸다. 카드가 주인 없이 남지 않게 한다.
- SDK 의 기본 대기 한도와 `timeout` 최대값은 확인하지 않았다 [미확인]. S3 시작 전에 가짜 `ask` 가 10분·60분 뒤 답하는 실험으로 확인한다. 한도가 있으면 매처 `timeout` 을 그 최대로 두고 원격 기한을 그 아래로 잡는다.

### 6-4. 하지 않는 것
- 렌더러를 React 등으로 바꾸기, IPC 221건 정리, `main.ts` 분해. 요청 밖이고 위험만 크다.

## 7. 모바일(Flutter)
- 범위: 로그인, 페어링(QR), 승인 목록, 상세, 승인·거절, 푸시, 기기 폐기, **앱 안 탈퇴**.
- 앱 안에서 계정을 만들 수 있으면 앱 안 탈퇴 기능이 필요하다(App Store 심사 5.1.1(v)) [미확인 원문, §11].
- 푸시를 눌러 열면 서버에서 목록을 다시 받아 해독한다(푸시에는 내용 없음).
- iOS 푸시는 APNs 키 설정과 실기기 검증이 필요하다. 앱이 꺼진 상태의 푸시는 실기기에서 확인한다.

## 8. 보안·프라이버시 원칙
1. **Claude 자격 증명 비접촉**(§1-3 T4). 서버·모바일은 Claude 토큰도 API 키도 모른다.
2. **서버는 모델을 부르지 않는다**(§1-3 R2).
3. **서버 연결은 프로필 속성으로 막는다.** 프로필 이름("work")이 아니라 `serverAllowed` 속성으로 판단한다(§2-4, §6-2). 이 속성이 거짓이면 원격 승인·원격 MCP 스위치를 켤 수 없다. 참이어도 "원격 승인 사용"은 기본 꺼짐.
4. **비밀 파일 정책 유지.** `.rauhaignore`(`loadSecretPolicy`)가 막는 파일은 로컬 MCP·터널 어디로도 나가지 않는다. S1 에서 테스트로 증명한다.
5. **하루 기억·회의 노트·기억 DB 는 서버로 보내지 않는다.** 1.0 에서 서버로 가는 것은 승인 암호문과 메타뿐이다.
6. **기기 분실.** 다른 기기에서 즉시 폐기, 이후 그 기기의 결정은 거부. 키는 다시 페어링해 새로 만든다.
7. **개인정보.** 서버가 저장하는 개인정보는 OAuth 식별자, 이메일(받는 경우), 기기 이름, 푸시 토큰이다. 처리방침에 항목·목적·보존 기간을 적는다. 서울 리전(ap-northeast-2) 밖으로 옮기지 않는다. 보존 기간과 법적 요구(개인정보 보호법)는 출시 전 검토한다 [미확인].

## 9. 단계별 로드맵과 완료 기준

기간은 쓰지 않는다. 순서와 "끝났다고 말할 조건"만 정한다.

| 단계 | 내용 | 완료 기준(실제로 돌려서 확인) |
|---|---|---|
| P0 | D0~D15 결정, Anthropic 에 D0·서명 질문(§9-1) 문의, 상업 약관 동의 | 사용자 승인. D0 문의 발송, 다른 계정(Codex·Kiro) 약관 확인, D15 서버 비용 추정 |
| P1 | S1 로컬 MCP 서버, S1b BYOK, 코드 서명(D12) | 번들이 Node 만으로 실행. 비밀 파일 정책 테스트 통과. VS Code 확장에서 도구 호출. BYOK 로 팀원 호출 성공. 팀원이 띄운 Bash 의 `env` 와 Docker·API 서버 환경에 rauha 가 넣은 키가 없음. 서명된 설치 파일이 mac·Windows 에서 경고 없이 열림 |
| P2 | 게이트웨이 뼈대: 로그인, 조직·계정, 기기, 페어링, 승인 API, 탈퇴 | 로컬 도커 DB 통합 테스트. 동시 결정 2건 중 1건만 성공. 탈퇴 후 데이터 삭제 확인 |
| P3 | S3·S4 `RemoteApprovals` + 터널 | 가짜 게이트웨이 대상 vitest + 실제 게이트웨이 로컬 연결 왕복. 오프라인·재접속·만료·버전 거절 시나리오. §6-3 훅 대기 한도 실험 결과 반영 |
| P4 | 모바일 승인 화면 + 푸시 + E2E | 실기기(iPhone)에서 앱 꺼진 상태 푸시 → 승인 → 데스크톱 반영. 서버 DB 에서 평문 명령어가 검색되지 않음 |
| P5 | 베타 | §10 점검표 통과 후 소수 공개 |
| (이후) | 원격 MCP(D10), 팀 기능(D9 2단계) | 별도 문서 |

### 9-1. 코드 서명·공증 계획(D12)
지금 설정: mac `identity: "-"`(ad-hoc), `notarize: false`, `hardenedRuntime: false`, Windows `sign: false`·`signAndEditExecutable: false` [코드 `electron-builder.yml:60,63,64,66,79`].
1. mac 공증에는 Developer ID 인증서와 `hardenedRuntime: true` 가 필요하다. hardened runtime 을 켜면 Electron 에 필요한 권한(entitlements)과 앱이 쓰는 권한(회의 비서의 마이크 등)을 목록으로 적어야 한다. 목록은 P1 에서 실제 기능을 하나씩 돌려 확정한다.
2. 앱 안의 실행 파일도 각각 서명해야 공증을 통과한다: Claude Code 실행 파일(`app.asar.unpacked/node_modules/@anthropic-ai/claude-agent-sdk-*`), 네이티브 모듈. **Anthropic 실행 파일을 rauha 인증서로 다시 서명하는 것이 약관의 "must not be modified"(§1-3 T6)에 걸리는지 모른다** [미확인]. 실행 파일이 이미 Anthropic 서명을 갖고 있는지부터 `codesign -dv` 로 확인하고, D0 문의에 함께 묻는다.
3. Electron fuse 로 `RunAsNode` 를 끄면 안 된다. `sqlite-runner.ts:41` 과 로컬 MCP 를 앱 실행 파일로 띄우는 길(`mcp-plugin-plan.md` §6)이 이것에 기댄다. 대신 이 기능을 쓰는 자식 프로세스는 앱이 직접 띄운 것뿐이라는 점을 보안 점검표에 적는다.
4. Windows 는 코드 서명 인증서로 설치 파일과 실행 파일에 서명한다. 인증서 종류(EV 여부)와 보관 방식(클라우드 서명 서비스 등)은 P1 에서 정한다 [미확인].
5. 자동 업데이트: 지금은 GitHub Releases 를 조회해 알리기만 한다 [코드 `shared/app-update.ts:3`]. 앱이 직접 내려받아 설치하게 바꾸면 내려받은 파일의 서명을 확인해야 한다. 1.0 은 지금 방식(알림 + 사용자가 설치)을 유지한다.

### 테스트 방침
- 게이트웨이: JUnit 5 + Testcontainers(로컬 도커 DB). dev·stage·prod 에 붙지 않는다. 승인 상태 전이, 만료, 폐기, 중복 결정, 재접속 재전송, 탈퇴를 먼저 덮는다.
- 데스크톱: 규칙은 엔티티·값 객체·DTO 메서드에 두고 한국어 규칙 문장 테스트(`ddd-entity-dto.md`). 가짜 터널 서버로 `RemoteApprovals` 시나리오.
- 계약: WebSocket·REST 메시지 스키마를 한 곳(JSON Schema)에 두고 서버·데스크톱·모바일이 같은 예제 파일로 검증한다.
- 빌드·타입 검사 통과와 테스트 통과는 따로 보고한다.

## 10. 베타 전 점검표
- [ ] BYOK 선택지가 있고, 로그인 화면에 구독 사용 안내 한 줄이 있다(R1). D0 문의를 보냈다. 상업 약관(Agent SDK·실행 파일 탑재 조건)에 동의했다.
- [ ] 서버 월 비용이 D15 상한 안이다. 상한을 넘으면 새 기기 연결을 멈추는 스위치가 있다.
- [ ] §1-3 원문을 출시 2주 안에 다시 열람해 열람일을 갱신했다(R4).
- [ ] 앱 화면·홈페이지·스토어 문구에 Claude·Anthropic 로고나 이름을 제품·기능 이름처럼 쓴 곳이 없다(T10).
- [ ] 홍보 문구에 "Claude 무료로" 같은 표현이 없다(§1-3 R3).
- [ ] 설치 파일이 서명·공증되어 mac Gatekeeper·Windows SmartScreen 경고 없이 열린다.
- [ ] 푸시 본문에 내용이 없다(샘플 10건 확인).
- [ ] 서버 DB 덤프에서 평문 명령어가 검색되지 않는다.
- [ ] 기기 폐기 후 터널·푸시가 즉시 끊긴다.
- [ ] 서버 없이 데스크톱을 쓰는 경로가 회귀 없이 동작한다.
- [ ] 앱 안 탈퇴가 되고 서버 데이터가 지워진다.
- [ ] 개인정보 처리방침·이용약관(저장 항목·보존 기간 명시). 법률 검토는 따로.

## 11. 위험과 미확인

### 위험
| 위험 | 영향 | 완화 |
|---|---|---|
| Anthropic 이 구독 로그인 제공을 "불가"로 답하거나 정책을 바꿈 | 사용자가 API 비용을 따로 낸다. 진입 장벽 | BYOK 를 P1 에 만들어 둔다. 구독 경로를 끄는 빌드 설정. Max·Ultra·Team 의 월 API 크레딧 안내(§1-3 참고) |
| 구독으로 도는 사용자 계정 제재(낮음) | **사용자 Claude 계정이 사전 통보 없이 제한**될 수 있음(A1, B1) | 로그인 화면 안내(R1), BYOK 선택지, D0 문의. 제재 보도가 나오면 바로 기본값을 BYOK 로 |
| 코딩 에이전트 앱이 "경쟁 제품"으로 해석됨(T9) | 상업 약관 위반 | D0 문의에 포함. "Claude Code 대체"로 홍보하지 않음 |
| 약관·과금 정책 변경 | 문구·기본값 수정 | 분기마다 원문 재확인(R4) |
| 서버 비용이 사용자 수에 비례해 늘어남(수익 없음) | 운영자 부담 | D15: 서버는 켜는 사람만, 최소 구성, 비용 상한과 차단 스위치 |
| E2E 구현 실수 | 보안 사고 | 직접 구현 금지, 검증된 라이브러리, 외부 리뷰 한 번 |
| 터널 불안정(노트북 절전) | 원격 승인 실패 | 로컬 카드가 항상 남음(§6-3 3번), 재접속 재전송 |
| 폰 오승인 | 위험 명령 실행 | 위험 요청은 폰 승인 불가, `allow-always` 없음 |
| 1인 개발 범위 과다 | 미완성 | 원격 MCP·팀 기능을 1.0 에서 뺌(D9·D10) |
| Apple 심사 거절 | 출시 지연 | 4.8·5.1.1(v) 원문 확인, 심사용 데모 계정 |

### 미확인
- SDK PreToolUse 훅의 대기 한도와 매처 `timeout` 최대값(§6-3). S3 전 실험.
- Claude Code 실행 파일을 rauha 인증서로 다시 서명해도 되는지, 이미 Anthropic 서명이 있는지(§9-1). P0 문의·P1 확인.
- Electron 사용자 지정 URL 스킴 로그인의 mac·Windows 동작(§5-3). P2.
- BYOK 키를 Bash 자식 프로세스에 남기지 않는 전달 방식(`apiKeyHelper` 등, §1-3 R1a). P1.
- 앱이 로컬 포트를 열지 않는다는 점: grep 결과이고 실행 확인은 안 함.
- E2E 알고리즘의 Dart·TS 라이브러리 지원(§5-5). P4 전.
- App Store 심사 지침 4.8(로그인)·5.1.1(v)(탈퇴) 원문. 검색으로 본 것은 포럼 요약뿐이다. P4 전.
- 개인정보 보존 기간·법적 요구. 베타 전.
- 각 에디터의 원격 MCP OAuth 지원 범위. D10 을 열 때.
- 앱 화면의 Claude·Anthropic 로고·이름 사용 전수 점검(T10). P1.
- rauha 가 함께 지원하는 다른 계정(Codex·Kiro 등)의 제3자 앱 로그인 약관. Anthropic 과 같은 기준으로 원문을 본다. P0.
- 상업 약관·소비자 약관의 버전 기록(이번에 본 것은 현행 본문만). P0.

## 12. 출처
- [A1] Claude Code Legal and compliance — https://code.claude.com/docs/en/legal-and-compliance (2026-12-16 열람, 갱신일 표시 없음)
- [A2] Agent SDK overview — https://code.claude.com/docs/en/agent-sdk/overview (2026-12-16 열람)
- [A3] Use the Claude Agent SDK with your Claude plan — https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan (2026-12-16 열람, 2026-10-30 표시. 2026-06-15·2026-10-07 갱신 기록 있음)
- [A4] Consumer Terms of Service — https://www.anthropic.com/legal/consumer-terms (2026-12-16 열람, 2025-10-08 시행)
- [A5] Commercial Terms of Service — https://www.anthropic.com/legal/commercial-terms (2026-12-16 열람, 2025-06-17 시행)
- [A6] Usage Policy — https://www.anthropic.com/legal/aup (2026-12-16 열람, 2026-12-08 시행)
- [A7] Agent SDK quickstart — https://code.claude.com/docs/en/agent-sdk/quickstart (2026-12-16 열람. 인증 방법은 API 키·Bedrock·Claude Platform on AWS·Vertex·Foundry 만 안내)
- [A8] Claude Code Authentication — https://code.claude.com/docs/en/authentication (2026-12-16 열람. `apiKeyHelper`·`ANTHROPIC_API_KEY` 가 Agent SDK 에도 적용된다고 적음)
- [B1] (2차) The Register, "Anthropic clarifies ban on third-party tool access to Claude", 2026-02-20 — https://assets.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access/
- [B2] (2차) WinBuzzer, 2026-02-19 — https://winbuzzer.com/2026/02/19/anthropic-bans-claude-subscription-oauth-in-third-party-apps-xcxwbn/ . 2차 자료끼리 2026-04·05 이후 과금 설명이 서로 어긋나고 A3 와도 다르다(예: "별도 월 크레딧" 주장). 과금은 A3 만 근거로 쓴다.
- [M1] MCP Authorization(latest, 2026-07-28 로 연결됨) — https://modelcontextprotocol.io/specification/latest/basic/authorization
- [M2] MCP 2025-11-25 changelog(Streamable HTTP Origin 403) — https://modelcontextprotocol.io/specification/2025-11-25/changelog
- [S1] Spring AI MCP Streamable-HTTP 서버 스타터 — https://docs.spring.io/spring-ai/reference/2.1/api/mcp/mcp-streamable-http-server-boot-starter-docs.html , https://docs.spring.io/spring-ai/reference/2.1-SNAPSHOT/mcp/server/streamable-http.html

## 13. 1판에서 바뀐 것
1. §1-3 사업 제약(Anthropic 약관) 추가, D0·D9~D14 추가.
2. 목표 3 에서 "앱이 꺼져 있을 때" 삭제(에이전트 루프가 데스크톱 안에 있음).
3. `allow-always` 를 "영구 허용"으로 본 1판 판단 정정(이번 실행 동안만), 승인에 기한이 없다는 사실 추가, 질문 카드를 원격 대상에서 뺌.
4. S2 삭제, 로컬 MCP 서버 위치를 `packages/desktop/src/mcp/server.ts` 로 `mcp-plugin-plan.md` 와 맞춤(1판은 `packages/mcp-local`).
5. 원격 MCP 를 1.0 에서 뺌. 열 때의 조건에 OAuth 2.1·RFC 9728·레포 허용 목록·평문 통과 고지 추가(1판은 고정 토큰, 도구 이름 범위).
6. 신뢰 경계 표에 "원격 MCP 결과는 게이트웨이를 평문으로 지남" 명시.
7. DB 에 조직 키, 구독, 탈퇴, 페어링 시도 횟수, 프로토콜 버전, 받는 폰별 암호문(`approval_envelope`), 보존 기간 표 추가. 결정 서명이 묶는 범위 명시.
8. 독립 검토(4차)에서 나온 것: 원격 승인 상태 기계(ack 재전송, 재시작 시 `hello.live`, 로컬 승리 보고), 폰 승인 차단 기준을 모델 메모 `risk` 에서 가드 판정 `firm` 으로 바꿈, 훅 `signal` 연결, "승인 카드" 용어 정정, `Approvals` 생성 위치 정정(`main.ts:311`), 게이트웨이 로그인을 외부 인가 서버 + PKCE + URL 스킴으로(로컬 포트 없음), D7 을 구성도에 맞춰 SNS 경유로, 서명·공증 계획(§9-1), 장애 시 동작·SLO, work 프로필을 속성(`serverAllowed`)으로, D13(유료 범위)·D14(플러그인 공개 배포) 추가.
9. 코드 서명을 범위 밖에서 1.0 필수로 옮김.
10. BYOK 키가 사용자 프로젝트로 새는 두 길(`projectEnv`, SDK `env` → Bash)과 규칙(R1a) 추가.
11. 숫자 갱신: 앱 0.3.41, IPC 221건, SDK 호출처 11곳(1판은 보조 호출 6개만), spec 파일 345·159개.
12. (2판 보강, 같은 날) 약관 원문 8곳을 다시 열람해 §1-3 을 고침. "T2·T3 해석이 갈린다"를 "공식 문구상 승인 없이는 불가"로 정정(A2·A7 이 Agent SDK 를 콕 집음, A6 2026-12-08 판 추가). D0 추천을 "BYOK 로 출시, 승인 받으면 구독 추가"로 바꿈. T8~T12(이용 정책·경쟁 제품·상표·AI 고지·자동 접근), R4(정기 재열람), 사용자 계정 제재 위험, 개인 사용과 배포의 구분, 출처 A4~A8·B1·B2 추가.
13. (2판 보강 2, 같은 날) 사용자 결정 "rauha 는 무료, 수익은 AI·도구 비용이 아닌 바깥에서"를 반영. D13 을 "전부 무료"로, `subscription` 테이블·구독 상태 API 삭제, D0 을 "구독 로그인 유지 + BYOK 선택"으로 되돌림(무료·공식 실행 파일 방식이라 위험이 낮은 회색지대, A3 의 "third-party app usage" 문장을 반대 근거로 추가), D15(서버 비용 최소 구성·상한·차단 스위치) 추가.
