# Rauha 도구·팀을 회사 Claude(VS Code 확장)에서 쓰는 계획안

2026-12-15 처음 작성, 2026-12-16 4판 · 문서만 작성(구현 없음). 아래 사실은 코드를 읽거나 로컬에서 직접 돌려 확인한 것이고 확인 방법을 적었다. 직접 돌려 보지 못한 것은 "공식 문서 기준" 또는 "모름"으로 따로 표시했다.

3판(같은 날 오후): 2판에서 "모름"이던 항목을 직접 시험해 닫았다. 실제 Rauha 코드로 11개 도구 서버를 번들해 Claude 바이너리에 붙여 서브에이전트 호출까지 확인했다(2-7). 시험에서 틀린 것도 나왔다: 플러그인 `settings.json` 의 허용은 적용되지 않았고, 하이픈 이름은 하이픈이 그대로 남는다. 아직 이 PC 에서 확인할 수 없는 것은 6절에 남겼다.

4판(2026-12-16): 사업용 기준 검토로 네 가지를 보탰다. (1) SessionStart 훅을 `cat` 대신 `node` 로 써서 Windows 에서도 돌게 함(3-3). (2) 데스크톱이 설치된 PC 에서는 Node 없이 앱 실행 파일로 서버를 띄우는 길(6절). (3) 회사 계정에서 쓸 수 없는 모델이 있을 때의 처리(3-3). (4) 인증은 플러그인이 다루지 않음을 Anthropic 약관과 대조해 명시(3-5). 서버·게이트웨이 전체 그림은 `mcp-gateway-redesign-plan.md` 2판.

1판에서 바뀐 것(2판): (1) 데스크톱 파일을 "그냥 가져다 쓴다"는 판단이 틀렸음을 번들 시험으로 확인하고 해결 방법을 확정했다. (2) 플러그인으로는 팀장 지침을 항상 켜 둘 수 없음을 확인하고 대안을 시험했다. (3) 열려 있던 결정을 권장안으로 정했다. (4) 도구별 입력, 오류, 시험, 위험, 완료 기준을 추가했다.

## 1. 목표와 범위

회사 사람들이 VS Code 의 Claude Code 확장에서 Rauha 와 같은 방식으로 일한다.
- 레포를 한 번에 훑는 읽기 도구(MCP) 11개.
- 팀장이 필요할 때만 팀원에게 넘기는 동작: 서브에이전트 8개 + 팀장 지침.
- 규칙(RULES.md)은 한 곳에서만 불러온다.

범위 밖: Rauha 앱 화면(할 일 탭·기억·회사 장부·하루 기억), 쓰기 도구(add_todo·remember·keep_rule), Rauha 앱의 오케스트레이션(BDD/TDD 흐름).

## 2. 확인한 사실

### 2-1. VS Code 확장은 CLI 와 같은 엔진이다 (직접 확인)

- 설치된 확장 `anthropic.claude-code-2.1.347` 안에 `resources/native-binary/claude` 가 있고 `--version` 이 `2.1.347 (Claude Code)` 다.
- 이 바이너리로 임시 폴더에서 돌린 시험이 모두 통과했다.
  - `.claude/agents/*.md` 서브에이전트가 불려 답을 받았다.
  - 프로젝트 `CLAUDE.md` 의 `@import` 규칙이 **메인과 서브에이전트 모두**에 들어왔다(서브에이전트가 파일을 열지 않고 import 된 값을 말했다). 서브에이전트에도 RULES.md 가 적용된다.
  - 프로젝트 `.mcp.json` 의 stdio 서버가 떴고 서브에이전트가 `tools: mcp__probe__where` 로 호출했다.
- 서브에이전트가 MCP 도구를 쓰려면 권한 허용이 있어야 한다. 허용 없이 호출하면 막힌다. 허용이 **먹은** 방법과 **안 먹은** 방법을 같은 서버로 각각 돌려 확인했다(3판, 2-7 참고).
  - 먹음: `--allowedTools 'mcp__plugin_rauha_rauha__*'`(와일드카드 포함), 프로젝트 `.claude/settings.local.json` 의 `permissions.allow` 와일드카드, `--settings <파일>`.
  - 안 먹음: **플러그인 자신의 `settings.json`**(정확한 도구 이름을 써도 막힘), 시험 폴더의 프로젝트 공유 `.claude/settings.json`(와일드카드·정확한 이름 모두, 3번 반복해도 같음). 공유 파일이 안 먹은 이유(신뢰 확인 때문인지)는 확인하지 못했다.
  - 그래서 배포 방식은 플러그인이 허용을 줄 수 없다는 전제로 짠다(3-3).
- 공식 문서 기준: 프로젝트 `.mcp.json` 서버는 처음 쓸 때 승인을 묻고, 신뢰하지 않은 폴더에서는 승인 대기로 남는다. 확장과 CLI 는 settings.json·플러그인을 공유한다.

### 2-2. 지금 Rauha 도구의 구조 (코드 확인)

- 도구 17개가 `packages/core/src/orchestration/infrastructure/workspace-mcp.ts` 에 있다. `createSdkMcpServer` 로 앱 안에서 만드는 인프로세스 서버다(`:264`). VS Code 확장은 여기 붙을 수 없으므로 별도 stdio 서버가 필요하다.
- 처리 함수 `workspaceToolHandlers(facts, seen)`(`:82`)와 입력 스펙 `SPECS`(`:225`)는 같은 파일 안에서만 쓰이고 `packages/core/src/index.ts` 에서 export 되지 않는다. 같은 파일이 `@anthropic-ai/claude-agent-sdk` 를 import 하므로(`:1`) 이 파일을 그대로 가져가면 SDK 가 딸려 온다. 핸들러·스펙을 SDK 와 무관한 파일로 나눠야 한다.
- 도구가 읽는 사실은 `WorkspaceFacts` 인터페이스(`application/workspace-facts.ts:12`) 뒤에 있고, 선택 항목이 없으면 그 도구는 자동으로 안 붙는다(`workspace-mcp.ts:122-207` 의 `if (x !== undefined)`). 구현은 데스크톱 파일들이고 `packages/desktop/src/main/team/compose.ts:229-251` 에서 조립한다.

| 도구 | 사실 구현(desktop/src/main) | 앱 밖에서도 되나 |
|---|---|---|
| workspace_repos, repo_changes | `git/repo-digest.ts` | 된다 |
| my_commits | `git/standup-log.ts` | 된다(앱의 하루 기억 `dayLog` 는 비운다) |
| repo_status, search_repos, file_history, show_commit | `git/workspace-git.ts` | 된다 |
| dependencies | `git/manifests.ts` | 된다 |
| read_spreadsheet | `files/spreadsheet.ts`(+ `loadSecretPolicy`) | 된다 |
| ci_runs, ci_log | `github/ci-facts.ts`, `github/actions-client.ts` | 된다. `gh auth token` 으로 토큰을 읽고 api.github.com 을 호출한다. gh 가 없거나 로그인 전이면 비로그인(시간당 60회) 상태로 동작하고 `signedIn:false` 를 돌려준다 |
| 레포 찾기 | core `discoverRepos`(`workspace/infrastructure/discover-repos.ts:55`) | 된다 |

앱 전용이라 회사용에서 뺀다: todo_list(할 일 탭), past_work(기억 저장소), company_notes(회사 장부), add_todo·remember·keep_rule(앱에 쓰기). 역할별 접근도 같은 기준이다: 지배인이 아닌 역할은 쓰기 도구 3개를 못 받는다(`domain/workspace-tools.ts:44-45`). 그래서 회사용 서버는 읽기 도구 11개다.

### 2-3. "앱 없이 Node 로 돈다"를 번들로 직접 확인했고, 1판의 가정이 틀렸음도 확인했다

위 사실 구현 파일에서 `electron` 을 import 하는 곳은 없다. 하지만 이 파일들은 `@rauha/core` **전체 index** 에서 `projectEnv`·`loadSecretPolicy` 등을 가져온다. 1판은 "그냥 가져다 쓰면 된다"고 했는데, 실제로 esbuild 로 묶어 보니 다음과 같다(`/tmp` 에서 시험, 프로젝트에 파일 남기지 않음).

| 번들 방식 | 모듈 수 | 크기 | SDK·playwright 포함 |
|---|---|---|---|
| `@rauha/core` index 그대로 | 288 | 약 857KB | 포함(`browser-mcp.ts` 가 `tool-kits.ts`·`fetch-log.ts` 를 통해 딸려 옴). SDK 를 external 로 빼면 실행 시 `ERR_MODULE_NOT_FOUND` 로 죽는다 |
| `@rauha/core` 를 얇은 파일(`projectEnv`·`loadSecretPolicy`·`listSecretFiles`·`discoverRepos`·`isRepo` 만 export)로 alias | 19 | 약 11KB | 없음. Node 만으로 실행되어 작업 공간 레포 13개를 찾아 `workspace_repos` 출력을 만들었다 |

따라서 해결은 "얇은 core 입구"다. 데스크톱 소스는 한 줄도 안 바꾸고 번들 때만 alias 로 바꿔 끼운다.

### 2-4. 독립 stdio 서버가 동작함 (직접 시험)

`@modelcontextprotocol/sdk` 1.32.2 로 만든 서버(`McpServer` + `StdioServerTransport`, `registerTool`)로 확인했다. 로컬에 설치하면 zod 4.6.7 이 함께 설치되고 Node 22 에서 돈다. Rauha 의 zod 는 `^4.1.0`(`packages/core/package.json`)이라 같은 스키마(`SPECS` 의 `shape`)를 그대로 쓸 수 있다.
- `.mcp.json` 에 `{"mcpServers":{"probe":{"command":"node","args":[...]}}}` 로 등록하면 뜬다.
- 서버 프로세스의 작업 폴더와 `CLAUDE_PROJECT_DIR` 가 둘 다 사용자가 연 프로젝트 폴더였다. 그래서 인자 없이 "지금 열린 작업 공간"을 알 수 있고, 여러 레포가 든 상위 폴더를 열면 `discoverRepos` 가 하위 레포를 찾는다.
- stdout 은 프로토콜 전용이라 로그는 stderr 로 낸다(SDK 문서).

### 2-5. 플러그인 배포 (직접 시험 + 공식 문서)

- 직접 확인: `.claude-plugin/plugin.json`(이름·`mcpServers`) + `agents/*.md` 플러그인을 `--plugin-dir` 로 붙이면 플러그인 서브에이전트가 플러그인 MCP 도구를 호출했다. 서버 경로의 `${CLAUDE_PLUGIN_ROOT}` 가 치환되었고 서버 작업 폴더는 사용자 프로젝트 폴더였다(플러그인 폴더 아님).
- 직접 확인: **플러그인 MCP 도구 이름은 `mcp__plugin_<플러그인>_<서버>__<도구>`** 다(`mcp__plugin_rauhaprobe_probe2__where` 로 호출됨). 레포 `.mcp.json` 으로 직접 등록하면 `mcp__rauha__<도구>` 다. Rauha 프롬프트(`workspaceGuide`, `crewAgents` 의 `tools`)는 후자 이름을 쓰므로 플러그인 방식이면 생성 스크립트가 이름을 바꿔 줘야 한다. 하이픈이 든 플러그인 이름도 시험했다(`rauha-team` + 서버 `rauha`): 도구 이름은 `mcp__plugin_rauha-team_rauha__where` 로 **하이픈이 그대로 남는다**. 이름 규칙이 단순하므로 플러그인 이름은 `rauha` 로 하고 도구는 `mcp__plugin_rauha_rauha__<도구>` 로 쓴다.
- **직접 확인(1판에 없던 것): 플러그인 루트의 `CLAUDE.md` 는 세션에 들어오지 않는다.** 플러그인 루트에 표식 문장을 넣은 `CLAUDE.md` 를 두고 물었더니 "NONE" 이었다. 그래서 팀장 지침을 플러그인 `CLAUDE.md` 로 배포할 수 없다.
- **직접 확인: 플러그인 `SessionStart` 훅이 stdout 으로 내보낸 글은 세션 맥락에 들어온다.** `hooks/hooks.json` 에 `cat "${CLAUDE_PLUGIN_ROOT}/brief.md"` 를 걸고 물었더니 표식 값을 그대로 답했다(`-p` 모드). 확장이 쓰는 입력 방식(`--input-format stream-json`)으로도 다시 돌렸고 표식 값이 그대로 답에 나왔다(2-7). 그래서 팀장 지침은 이 훅으로 싣는다.
- 공식 문서 기준: 플러그인 서브에이전트는 frontmatter 의 `hooks`·`mcpServers`·`permissionMode` 가 무시된다. 그래서 MCP 는 플러그인 쪽에 두고 서브에이전트는 `tools` 로 이름만 가리킨다. 사내 마켓플레이스는 `.claude-plugin/marketplace.json`(`name`·`owner`·`plugins[]` 의 `name`·`source`)이고 설치는 `/plugin marketplace add <org>/<repo>` → `/plugin install rauha@<마켓>`.
- 공식 문서 기준: 레포 `.claude/settings.json` 에 `extraKnownMarketplaces`·`enabledPlugins` 를 커밋해도 설치가 자동은 아니다. 각자 `claude plugin install rauha@<마켓> --scope project` 를 한 번 해야 하고, 자동 설치는 관리형(managed) 설정에서만 된다. 직접 시험하지 않았다.

### 2-6. 서브에이전트 정의로 바꾸는 방법 (코드 + 공식 문서)

- `crewAgents()`(`infrastructure/direct-crew-agents.ts`)가 이미 팀원별 정의를 만든다: `description, prompt, model, effort, tools, maxTurns, background`. 사용자 룰은 `withUserRules` 로 prompt 에 붙는다. 서브에이전트 frontmatter 는 `name`·`description` 필수, `tools`·`model`(`sonnet`·`opus`·`haiku`·`fable`·전체 ID·`inherit`)·`effort`·`maxTurns`·`background` 가 대응된다. 모델 전체 ID 는 `MODEL_ID`(`domain/team.ts:19`).
- 팀원 프롬프트에는 rauha 앱 전용 문구가 이미 걸러져 있다(`subagentRules`, `SUBAGENT_ROLE`, 서브에이전트용 `AS_SUBAGENT`). 변환 스크립트는 이 함수를 그대로 부르면 되고 프롬프트를 다시 쓰지 않는다.
- 팀장 지침 원형은 `crewBrief(roles)` 의 `<rauha-team>` 이다(앱 쪽 문구 "rauha 에서 팀을 만들었다"는 회사용에서 "팀이 있다"로 바꿔야 한다).
- 팀원에게 다시 위임하지 못하게 하려면 팀원 `tools` 에 `Agent` 를 넣지 않는다(`tools` 를 명시하면 나머지는 제외된다 — 공식 문서 기준).

### 2-7. 실제 Rauha 코드로 만든 서버를 Claude 바이너리에 붙여 시험 (3판, 직접 확인)

`/tmp` 에 프로토타입을 만들었다(프로젝트에는 파일 없음). 실제 `workspaceToolHandlers`·`SPECS`(임시 사본에 `export` 만 추가)와 실제 데스크톱 사실 구현(repo-digest, standup-log, workspace-git, manifests, spreadsheet, ci-facts, actions-client)을 esbuild 로 묶고, `@rauha/core` 는 얇은 입구로, SDK 는 빈 대역으로 alias 했다. 도구 등록은 `McpServer.registerTool` + `StdioServerTransport`.

- **번들**: 모듈 267개, 1.45MB 한 파일(`@modelcontextprotocol/sdk`·zod 포함, SDK·playwright 없음). Node 22 에서 실행됨.
- **직접 JSON-RPC 로 호출**(작업 폴더 `backend/`, 레포 13개): `tools/list` 11개. 호출 결과: workspace_repos 레포 13개, repo_changes, repo_status, search_repos(`is_mokha` 11줄), dependencies, file_history, my_commits, ci_runs(GitHub 실제 실행 목록) 모두 정상. 잘못된 입력은 `isError` 로 돌아온다: `since` 형식 오류, `-` 로 시작하는 commit(`--output=x`), 없는 파일(read_spreadsheet).
- **레포가 아닌 폴더**(`/tmp`): workspace_repos 는 "작업 공간에 저장소가 없어요", search_repos 는 `No repository matched. Repositories: (none)` 로 이유가 나온다.
- **Claude 바이너리에 연결**(확장과 같은 입력 방식 `--input-format stream-json` + `--output-format stream-json`, 플러그인 `rauha` 를 `--plugin-dir` 로):
  - 초기화 메시지에 MCP 서버 `plugin:rauha:rauha` 가 `connected`, 서브에이전트 `rauha:surveyor` 가 보인다.
  - 훅이 내보낸 표식 값을 메인이 답했다.
  - 메인이 `Agent`(`rauha:surveyor`)를 불렀고 서브에이전트가 `mcp__plugin_rauha_rauha__workspace_repos` 를 호출했다.
  - 작업 폴더가 레포 상위 폴더(`backend/`)일 때 레포 13개를 찾아 두 개가 `qa` 브랜치라고 답했고, 레포가 없는 폴더에서는 0개였다. 서버는 Claude 가 열어 준 작업 폴더를 그대로 쓴다(내가 환경변수로 준 값은 무시되고 Claude 가 `CLAUDE_PROJECT_DIR` 를 정한다).
- **GitHub 로그인**: `gh` 로그인 상태에서 ci_runs 는 실제 실행 목록, ci_log 는 성공한 실행에 "실패한 작업이 없어요". PATH 에서 `gh` 를 뺀 상태에서는 비로그인으로 조회를 시도하고 비공개 레포라 "최근 Actions 실행이 없어요 · GitHub 저장소가 아니라 보지 못함(읽기 실패)"으로 나온다.

시험에서 드러난 고칠 점(3-2 에 반영):
1. 없는 run_id 로 ci_log 를 부르면 `rauha could not read the workspace.` 라는 일반 문구만 나온다. 원인 문구(GitHub 가 알려 준 이유)가 안 보인다.
2. 비로그인 때 ci_runs 가 "GitHub 저장소가 아니라 보지 못함" 이라고 해서 실제 이유(로그인 필요, 비공개 레포)를 오해하게 한다.

## 3. 설계 (확정안)

### 3-1. 코드 변경 3곳, 데스크톱 이동은 하지 않는다

1판의 "사실 구현을 core 로 옮길지"는 **옮기지 않는 것**으로 정한다. 이유: 2-3 에서 alias 번들만으로 앱 없이 돌았고, 옮기면 데스크톱 import 수십 곳과 `shared/git-api` 의 타입(`GitErrorCode`)까지 따라 움직인다(`git-run.ts:3`). 요청 범위(회사에서 쓰기)에 비해 변경이 크다. 나중에 필요해지면 그때 옮긴다.

1. **core: 핸들러·스펙을 SDK 와 무관한 파일로 분리** (순수 이동 + export)
   - 새 파일 `orchestration/infrastructure/workspace-handlers.ts`: `workspaceToolHandlers`, `SPECS`, `guarded`/`acted`, `workspaceGuide`, `WHEN` 를 `workspace-mcp.ts` 에서 옮긴다. import 는 domain 과 `zod` 만(SDK 없음).
   - `workspace-mcp.ts` 는 `workspaceToolServer`/`withWorkspace` 만 남기고 새 파일에서 가져온다(동작 동일).
   - `core/package.json` 의 `exports` 에 `./workspace` 를 추가한다(기존 `./jobs` 와 같은 모양). 핸들러·스펙·`WorkspaceText`·`matchRepos`·`projectEnv`·`loadSecretPolicy`·`discoverRepos` 를 내보낸다. 번들 때 `@rauha/core` 가 이 입구로 alias 된다.
2. **desktop: stdio 진입점과 번들** — `packages/desktop/src/mcp/server.ts`(새 파일)
   - `CLAUDE_PROJECT_DIR`(없으면 cwd)에서 `discoverRepos` → `WorkspaceFacts` 조립(2-2 표의 11개, 앱 전용 항목은 안 넣음) → `McpServer` 에 도구 등록 → `StdioServerTransport`.
   - 조립은 `compose.ts:229-251` 의 같은 모양이지만 그 파일은 앱 의존이 많아 재사용하지 않고, 필요한 줄만 새 진입점에 쓴다(복사된 줄 수는 약 20줄).
   - `scripts/build.mjs` 에 항목 하나 추가: `alias: {'@rauha/core': <얇은 입구>}`, `platform: node`, `format: esm`, `outfile: dist/rauha-mcp.mjs`. 이미 같은 파일이 esbuild 로 여러 번들을 만든다(`scripts/build.mjs:29-42`).
3. **플러그인 레포(새)**: `rauha` 플러그인(3-3). 번들 결과 `server/rauha-mcp.mjs` 를 커밋한다(사용자 PC 에서 빌드하지 않게). 번들이 소스와 어긋나지 않게 CI 에서 재빌드 후 diff 가 없는지 본다.

### 3-2. 서버 동작 규칙

- **도구 11개, 모두 읽기 전용**: workspace_repos, repo_changes, my_commits, repo_status, search_repos, file_history, show_commit, ci_runs, ci_log, dependencies, read_spreadsheet. 입력 스키마·설명은 `SPECS` 를 그대로 쓰므로 Rauha 와 같다.
- **오류**: 도메인 규칙 위반(`DomainError`)은 이유를 담아 `isError` 로 돌려 Claude 가 고쳐 다시 부르게 한다(`guarded`, 지금과 같다). 그 밖의 예외는 일반 문구만 돌린다.
- **GitHub 오류 문구 두 곳을 고친다**(2-7 의 고칠 점): `ci_log` 는 `GitFailure` 의 이유를 그대로 돌려주고, `ci_runs` 는 비로그인 + 읽기 실패일 때 "gh auth login 이 필요하거나 비공개 레포일 수 있음"을 알린다. 둘 다 `ci-facts.ts`/`WorkspaceText` 의 문구 변경이라 데스크톱 CI 탭 표시와 겹치는지 같이 확인한다.
- **`seen` 콜백은 no-op**: 앱의 "연 곳" 표용이라 회사용에서는 쓸모없다.
- **보안**: 비밀 파일 제외(`loadSecretPolicy`)는 search·show_commit·read_spreadsheet 에 그대로 적용된다. 서버는 stdio 라 네트워크로 열리지 않고, 접근 권한은 실행한 사람의 로컬 git·`gh` 로그인 그대로다. GitHub 토큰은 `gh auth token` 으로 서버 안에서만 쓰고 출력하지 않는다(`actions-client.ts:25-33`).
- **입구 검사**: `since` 날짜 형식, `-` 로 시작하는 revision 거부, 경로·패턴 길이 제한은 `WorkspaceToolInput`(`domain/workspace-tools.ts`)이 이미 한다. 새로 쓰지 않는다.
- **로그**: stderr 로만. stdout 에 쓰면 프로토콜이 깨진다.

### 3-3. 플러그인 `rauha`

```
rauha/
├── .claude-plugin/plugin.json      # name: rauha, mcpServers.rauha → ${CLAUDE_PLUGIN_ROOT}/server/rauha-mcp.mjs
├── server/rauha-mcp.mjs            # 번들(생성물)
├── agents/*.md                     # 팀원 8개(생성물)
├── hooks/hooks.json                # SessionStart: node 로 brief.md 를 stdout 으로 → 팀장 지침
└── brief.md                        # 팀장 지침(생성물, crewBrief 원문 변환)
```

- 도구 이름은 `mcp__plugin_rauha_rauha__<도구>` 가 된다(2-5). `agents/*.md` 의 `tools` 와 `permissions.allow`, `brief.md` 의 도구 안내가 모두 이 이름이어야 한다. 생성 스크립트가 한 번에 바꾼다(손으로 안 고친다).
- `agents/*.md`: `crewAgents()` 결과를 변환하는 스크립트가 쓴다(손 복사 금지). 팀원 8개: surveyor, implementer, tester, reviewer, debugger, designer, writer, securitychecker. 변환 항목은 `name`, `description`, `model`(전체 ID), `effort`, `maxTurns`, `tools`, prompt 본문.
- **허용은 플러그인이 줄 수 없다**(2-1 시험: 플러그인 `settings.json` 은 안 먹음). 그래서 설치 안내에 허용 한 줄을 넣는다. 먹는 것으로 확인한 위치는 `.claude/settings.local.json`(프로젝트, 개인 것)이다: `{"permissions":{"allow":["mcp__plugin_rauha_rauha__*"]}}`. 사용자 전체 설정(`~/.claude/settings.json`)에 두는 안은 이 PC 의 설정을 건드리지 않으려고 시험하지 않았다. 첫 호출 때 뜨는 권한 창에서 "항상 허용"을 고르는 방법도 있으나 그 창이 서브에이전트 호출에도 뜨는지는 대화형 확장에서 시험하지 못했다. 설치 안내와 시범(4단계 6번)에서 확인한다.
- 서브에이전트 정의에는 `mcpServers`·`hooks`·`permissionMode` 를 쓰지 않는다(플러그인에서는 무시됨).
- **훅 명령은 `node` 로 쓴다(4판).** 3판 시험의 `cat "${CLAUDE_PLUGIN_ROOT}/brief.md"` 는 macOS 에서만 돌렸다. Windows 에서 훅이 어떤 셸로 도는지 확인하지 않았으므로 셸 명령에 기대지 않는다. 서버가 어차피 Node 를 요구하므로 `node "${CLAUDE_PLUGIN_ROOT}/hooks/brief.mjs"`(brief.md 를 읽어 stdout 으로 쓰는 몇 줄)로 바꾼다. Windows 에서 경로에 공백이 있을 때 따옴표 처리는 6단계 시범에서 확인한다 [미확인].
- **모델 등급(4판).** 팀원 정의는 `MODEL_ID` 의 전체 ID 를 쓴다(`domain/team.ts:19`). 회사 플랜에서 막힌 모델이 있으면 서브에이전트가 실패한다. 생성 스크립트에 "등급 → 모델" 덮어쓰기 표를 두고 기본은 Rauha 값, 회사 배포판은 그 표로 바꾼다. 막힌 모델을 불렀을 때 오류가 어떻게 보이는지는 시범에서 확인한다 [미확인].

### 3-4. 규칙(RULES.md)

프로젝트 또는 사용자 `CLAUDE.md` 에 `@import` 한 곳만 둔다. 서브에이전트도 받는 것은 2-1 에서 확인했다. Rauha 앱의 `keep_rule` 과 겹쳐 이중 로드되는 문제는 VS Code 쪽에는 `keep_rule` 이 없어 생기지 않는다.

### 3-5. 인증은 플러그인이 다루지 않는다 (4판)

회사 사람들은 VS Code 확장에 각자 Claude 계정으로 로그인한다. 플러그인은 그 세션 안에서 도구·서브에이전트·훅만 더하고 Claude 자격 증명을 읽거나 넘기지 않는다. Anthropic 약관의 "developers may not collect, store, or intermediate Claude.ai credentials or session tokens"(code.claude.com/docs/en/legal-and-compliance)에 걸리지 않는 구조다. 서버가 GitHub 에 쓰는 토큰은 사용자 PC 의 `gh auth token` 이고 서버 프로세스 밖으로 내보내지 않는다(3-2 보안).

## 4. 단계와 통과 조건

각 단계는 아래 조건을 만족해야 다음으로 간다. 구현할 때 Rauha 레포 규칙(`CLAUDE.md`): 규칙을 바꾸면 실패하는 `*.spec.ts` 부터, 끝내기 전에 `yarn typecheck`·`yarn test`.

1. **core 분리**: 핸들러·스펙을 `workspace-handlers.ts` 로 옮기고 `./workspace` export 추가. 통과 조건: 기존 `workspace-mcp.spec.ts` 가 수정 없이 통과, `yarn typecheck`·`yarn test` 통과, `workspace-handlers.ts` 의 import 에 SDK 가 없음을 검사하는 spec 추가.
2. **진입점·번들**: `server.ts` + `build.mjs` 항목. 통과 조건: (a) 번들 입력 목록에 `claude-agent-sdk`·`browser-mcp` 가 없음(번들 spec), (b) 번들을 stdio 로 띄워 `tools/list` 가 11개, (c) 임시 git 레포 두 개를 상위 폴더에 두고 `workspace_repos`·`repo_changes`·`search_repos` 호출이 맞는 값, (d) 비밀 파일 이름의 파일이 search 결과에서 빠짐, (e) 잘못된 `since` 가 `isError` 로 돌아옴.
3. **VS Code 연결**: 2단계 번들을 플러그인으로 붙여 VS Code 확장에서 `/mcp` 로 연결, 서브에이전트가 호출. 통과 조건: 허용 없이 막히는 것과 `.claude/settings.local.json` 허용 후 통과하는 것을 둘 다 본다. (Claude 바이너리 + 확장 입력 방식으로는 3판에서 이미 통과, 2-7. 여기서는 확장 화면에서 같은지 본다.)
4. **고칠 점 반영과 도구 확인**: 2-7 의 GitHub 오류 문구 두 곳을 고치고, 11개 도구를 번들로 다시 호출. 통과 조건: 없는 run_id 가 이유를 담아 나옴, 비로그인 ci_runs 가 로그인 안내를 함, 레포가 아닌 폴더 문구 유지.
5. **플러그인 패키징**: 팀원 `.md`·`brief.md`·훅 생성 스크립트와 사내 마켓플레이스 레포. 통과 조건: 새 임시 프로젝트에서 `claude plugin install rauha@<마켓> --scope project` 후 (a) 서브에이전트 8개가 보임, (b) MCP 도구 11개가 `mcp__plugin_rauha_rauha__*` 로 보임, (c) 훅 지침이 맥락에 들어옴, (d) `agents/*.md` 의 `tools` 이름이 실제 도구 이름과 일치(생성 스크립트 spec).
6. **회사 1~2명 시범**: 위임 기준·모델 등급 조정. 이 단계에서 6절의 회사 환경 항목(Node·OS·권한 창)을 확인한다.

## 5. 결정 (1판의 열린 항목을 정리)

| 항목 | 결정 | 이유 |
|---|---|---|
| 사실 구현을 core 로 옮길지 | 옮기지 않음, alias 번들 | 2-3 에서 앱 없이 돌았고 이동은 변경이 큼 |
| 서버 위치 | `packages/desktop/src/mcp/server.ts` | 사실 구현·esbuild 가 이미 거기 있음. 새 패키지는 desktop 파일을 상대 경로로 가져와 `rootDir` 문제가 생김 |
| 배포 방식 | 플러그인 `rauha`(사내 마켓플레이스) | 서브에이전트·MCP·훅을 한 묶음으로 배포. 초기 시험은 레포에 `.mcp.json` 직접 커밋이 가장 단순하고 이 경우 이름이 `mcp__rauha__*` 라 변환이 필요 없다 |
| 팀장 지침 | 플러그인 `SessionStart` 훅 | 플러그인 `CLAUDE.md` 는 안 들어옴(2-5 직접 확인) |
| 모델 등급 | Rauha 기본값 그대로 시작 | 시범 후 조정(6단계) |
| 서버 번들 위치 | 플러그인 레포에 생성물 커밋 + CI 재빌드 diff 검사 | 사용자 PC 에 빌드 도구를 요구하지 않음 |

## 6. 위험과 남은 모름

이 PC(macOS)에서 닫은 것은 2절에 적었다. 아래는 이 PC 에서 확인할 수 없는 것이다.

- **회사 PC 의 Node.** 서버는 `node` 로 실행하고 Node 22 이상이 필요하다(`package.json` engines). 이 PC 는 22.22.0 으로 돌았다. 회사 PC 에 Node 가 PATH 에 있는지는 이 PC 에서 알 수 없다. 없으면 서버가 안 뜬다(플러그인 MCP 연결 상태가 `failed` 로 보인다). 설치 안내 첫 줄을 `node -v` 확인으로 한다. **Rauha 데스크톱이 설치된 PC 에서는 Node 없이 띄울 수 있다(4판):** 앱 실행 파일을 `ELECTRON_RUN_AS_NODE=1` 로 실행하면 Node 처럼 스크립트를 돈다. 데스크톱이 이미 이 방식으로 자식 프로세스를 띄운다(`main/db/sqlite-runner.ts:21,41`, `main/auth/claude-login.ts` 는 반대로 이 값을 지운다). 다만 기존 쓰임은 `-e` 로 코드를 넘겨 "asar 안에서도 된다"고 적혀 있다(`main/db/sqlite-child.ts:5`). 파일인 `rauha-mcp.mjs` 는 asar 밖에 풀어 두는 설정(`asarUnpack`)이 필요할 수 있다. 이 방식으로 `rauha-mcp.mjs` 를 돌린 시험은 아직 없다 [미확인]. 플러그인 쪽 `command` 를 OS 별 앱 경로로 둘지는 이 시험 뒤 정한다. 데스크톱이 없고 Node 도 없는 PC 가 많으면 단일 실행 파일(`node --experimental-sea-config`)을 쓰는데, OS 별로 따로 만들어야 하고 이 PC 에서는 macOS 것만 만들 수 있다.
- **Windows.** 사실 구현이 `git` 을 `execFile` 로 실행한다(`git-run.ts:30`)고 `windowsHide: true`(`:32`)가 있어 Windows 를 고려한 코드지만, 실행은 macOS 에서만 했다. 회사 OS 에서 6단계 시범으로 확인한다.
- **확장 화면에서의 권한 창.** Claude 바이너리와 확장의 입력 방식(`stream-json`)으로는 확인했지만, 확장 UI 의 권한 창이 서브에이전트의 MCP 호출에도 뜨고 "항상 허용"이 저장되는지는 UI 를 사람이 눌러 봐야 한다.
- **공유 `.claude/settings.json` 허용.** 시험 폴더에서는 안 먹었고 이유를 확인하지 못했다. 이 방식에 기대지 않고 `settings.local.json` 안내로 간다.
- **번들이 core 의 새 import 로 깨질 수 있음.** 데스크톱 파일이 `@rauha/core` 에서 새 심볼을 가져오면 얇은 입구에 없어 번들이 실패한다. 실패는 빌드에서 바로 드러나고(조용히 SDK 가 딸려 오지 않음) 2단계 (a) 검사가 이를 잡는다.
- **서버 버전과 팀원 정의의 어긋남.** `agents/*.md`·`brief.md` 는 `crewAgents`/`crewBrief` 에서 생성하므로 Rauha 쪽이 바뀌면 다시 생성해 새 플러그인 버전으로 낸다. 버전 올림을 CI 에서 강제할지는 정하지 않았다.
