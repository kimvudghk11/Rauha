# 변경 이력

## 2026-12-15 rauha 용 CLAUDE.md 요약본(v0.3.29)

- `claudeMdRoot`: ~/.claude/CLAUDE.rauha.md 가 있으면 그것을, 없으면 ~/.claude/CLAUDE.md 를 펼쳐 붙인다(main.ts claudeMdText). 원문은 회사 폴더에서 매 턴·코드 팀원마다 약 11KB 가 붙었는데, 사용자 요약본은 약 2.7KB.
- 요약본 내용(작업 방식·기록·테스트·브랜치·보안·보고)은 사용자 PC 의 파일이라 저장소에 넣지 않음. 원문 규칙이 바뀌면 요약본도 손으로 맞춰야 한다.
- 시험: claude-md.spec 1개 추가. yarn test 6613개 통과.

## 2026-12-15 8만 토큰 상한 검증 시험 추가

- chat-session.spec: 메인 채팅이 7만이면 앞 세션을 잇고(새 말만), 9만이면 앞 대화 요약(<conversation>: 앞 질문·답)을 들고 새로 여는지. 상한을 15만으로 되돌리면 이 시험이 실패하는 것도 확인(빈 시험 아님).

## 2026-12-15 메인 채팅 이어 가기 상한 15만 → 8만 토큰(v0.3.28)

- 메인 채팅은 Claude Code 처럼 한 세션을 이어 가서 매 턴 앞 대화 전체를 다시 읽는다. 프롬프트 글을 줄인 것(턴당 수천 바이트)보다 이 크기가 훨씬 커서, 대화가 8만 토큰을 넘으면 앞 대화 요약과 함께 새로 열게 함(DirectChain MAX_CONTEXT). 8만~15만 사이에서 매 턴 다시 읽던 양이 절반 가까이 준다. 대신 새로 열 때 앞에서 읽은 파일 내용은 요약만 남는다.
- 시험: direct-chain.spec 기대값 8만으로, 7.9만은 잇는다 추가. yarn test 6611개 통과.

## 2026-12-15 프롬프트 감량 3차(v0.3.27)

- 팀원 역할 글의 "Use this depth to see further, never to guess…" 줄(역할마다 약 220B)을 빼고 공통 지침(AS_SUBAGENT)에 "Rest every claim on what you read or ran; the project's own conventions win over your preferences." 한 번만.
- surveyor 서브에이전트 역할 글: 팀 흐름용("영역 노트를 써서 저장")이 그대로 붙어 지배인 질문과 안 맞았다 → "지배인 질문에 file:line 사실 목록으로 답한다" 짧은 글로(SUBAGENT_ROLE).
- 실측(팀원 프롬프트, 바이트): surveyor 2118→1833, implementer 2369→2201, tester 2866→2698, reviewer 2290→2122, debugger 2307→2139, designer 2719→2551, writer 3678→3510, securitychecker 2312→2144(오늘 처음 대비).
- 사용자 데이터 정리(사용자 요청): rauha 기억에서 Claude Code MEMORY.md 를 복사해 둔 메모(약 5KB, 매 턴 지배인에게 붙던 것)를 지움. 백업은 로컬 임시 폴더. 켜져 있는 앱은 기억을 메모리에 들고 있어서 다시 켤 때 적용.
- 시험: direct-crew-agents.spec 2개 추가. yarn test 6611개 통과.

## 2026-12-15 프롬프트 감량 2차(v0.3.26)

- CLAUDE.md(사용자 ~/.claude/CLAUDE.md + @import, 회사 폴더에서 약 11KB)는 코드를 쓰거나 검사하는 팀원(implementer·tester·debugger·reviewer·securitychecker)에게만. surveyor·writer·designer 는 지배인이 넘긴 일만 해서 뺌 → 그 셋을 부를 때마다 약 11KB(약 3천 토큰) 덜 씀. 빠지는 보안 규칙 대신 모든 팀원 공통 지침에 "비밀값(.env 값·키·자격 증명)을 읽거나 출력하지 않는다" 한 줄.
- tester 기본 effort high → medium(정해 준 동작을 테스트로 쓰는 일이라 깊은 생각이 덜 필요). 사용자가 팀 설정에서 바꾼 값은 그대로.
- 사용자 룰·취향·rauha 기억 블록 머리말을 짧게(뜻 그대로).
- 시험: direct-crew-agents.spec 1개 추가, role-settings.dto.spec 기대값 2개 medium 으로. yarn test 6609개 통과.
- 사용자 데이터라 안 건드린 것: rauha 기억에 Claude Code MEMORY.md 를 통째로 복사한 메모(약 5KB)가 있어 매 턴 지배인에게 붙는다.

## 2026-12-15 프롬프트 감량 1차(v0.3.25)

- 실측(바이트): 지배인 지침 direct.md 4529 → 3155, 팀 안내 crewBrief(팀원 8명) 3521 → 2492, 팀원 공통 지침 AS_SUBAGENT 약 1150 → 1010. 지배인이 매 턴 받는 rauha 글이 약 8.0KB → 5.6KB(−30%, 약 600 토큰).
- 방법: 같은 말을 두 번 하던 줄(heredoc·tail·한 턴에 묶기)을 합치고, "왜"는 한 구절만 남김(Claude 4 계열은 지시를 그대로 따르므로 강조·반복이 필요 없다는 공식 프롬프트 가이드 기준). 시험이 지키는 규칙 문장은 모두 그대로.
- 그대로 둔 큰 것: Claude Code 기본 시스템 프롬프트(고정·캐시됨), 사용자 ~/.claude/CLAUDE.md(+RULES.md 11KB, 회사 폴더에서만 붙음 — personal 은 설정에서 꺼져 있음), rauha 기억(notebook 7KB).
- 시험: yarn test 6608개 통과.

## 2026-12-15 델피 우클릭 대화창(v0.3.24)

- 바탕화면 델피를 우클릭하면 메뉴 대신 작은 대화창이 뜬다. 위에 허락 카드(Allow once / Deny), 가운데 Main(또는 ▾ 로 고른 세션) 최근 대화 6개, 아래 new look 입력칸. Main 에서 말하면 새 일, 세션에서 말하면 그 세션에 이어 붙인다. 할 일·메모 칩은 같은 입력칸을 그 일로 바꾸고, `⋯`·`탭 · Docker` 칩은 예전 우클릭 메뉴를 연다. 왼쪽 클릭은 그대로.
- 자리: 델피가 화면 아래쪽이면 위로, 위쪽이면 아래로, 위아래 다 모자라면 넓은 옆(왼쪽/오른쪽)으로. 늘 화면 안(`placeQuick`). 창은 투명 모서리.
- 시험: quick-panel.spec.ts 에 대화 고르기 4개·자리 4개 추가. 처음 쓴 자리 기대값이 창과 델피 사이 8px 를 빼먹어 고쳤다(코드는 맞았음). quick.css 가 토큰 밖 색·글자 크기를 써서 ui-components.spec 2개가 실패 → 토큰으로 바꿈. yarn test 6608개 통과. 실제 quick.js·css 를 가짜 데이터로 띄워 사진 확인(대화창·세션 목록).
- 안 한 것: 이미지 붙이기·`/`·`@`(작은 창에선 뺌), Always 허락(빠른 창은 once/deny 만).

## 2026-12-15 팀원 프롬프트에도 세션 줄이기

- 팀원(서브에이전트) 공통 지침 `AS_SUBAGENT`(direct-crew-agents.ts)와 예전 흐름 공통 지침 `prompts/_common.md` 에 넣음: 시험은 한 스크립트로, 긴 줄은 `cut -c1-300`, `&&` 뒤 파일 확인, 디스크 전체 검색 대신 `mdfind`, `claude -p` 는 `--strict-mcp-config`, 일이 요청보다 커지면 멈추고 보고.
- 시험: direct-crew-agents.spec.ts 에 1개 추가. yarn test 6600개 통과.

## 2026-12-15 채팅: 세션 목록을 다시 왼쪽에 길게, 화면을 2:8 로

- 0.3.22 의 "위쪽 바에서 펼치는 목록"이 사용자가 말한 모양과 달랐다(AI 정정). 사용자 설명: 왼쪽 2 = 세션과 이전 대화, 오른쪽 8 = new look 채팅, Repo 탭처럼 한 테두리 안에서 나눔.
- Agents 배치를 테두리 하나 안의 2:8(`minmax(180px, 2fr) minmax(0, 8fr)`)로 바꿨다. 왼쪽 목록은 위에서 아래까지 길게: Main → Sessions(진행 중, 있을 때만) → Previous chats(끝난 대화). 오른쪽 위 바는 지금 대화 제목 · ⟲(목록 접기·펴기) · +(새 대화). 입력창은 0.3.22 의 new look 상자 그대로.
- 확인: 가짜 팀으로 앱을 띄워 사진을 찍고 열 너비(239px : 955px)와 목록 순서를 화면 안에서 확인. `yarn typecheck` 오류 0, `yarn test` 통과.

## 2026-12-15 채팅: 세션 목록은 위쪽 바, 입력창은 new look 식

- 에이전트 배치(Agents)의 왼쪽 세션 목록을 위쪽 바로 옮겼다(VS Code Claude Code 예전 모양): 지금 대화 제목 ▾ · 허락 기다림 수 · 세션(⟲) · 새 대화(+). 제목이나 ⟲ 를 누르면 Main 과 태스크 목록이 바 아래로 펼쳐지고, 고르거나 바깥을 누르거나 Esc 면 닫힌다.
- 입력창을 new look 처럼 큰 둥근 상자 하나로: 글 칸(기본 높이 56px, 최대 240px) 아래 단추 줄 — + (이미지 붙이기), / (명령), @ (폴더·파일), 지금 묻는 대상 칩(Claude team · Kiro · ChatGPT), 보내기(↑). 키 안내 줄은 "Shift+Enter new line" 하나만 남겼다.
- 확인: 시험용 가짜 팀으로 앱을 띄워(`RAUHA_FAKE_TEAM=1`, 임시 홈) 화면을 찍고, 화면 안에서 바·목록·단추 줄 DOM 을 확인했다(목록이 맨 위에 뜸, 세션을 고르면 닫히고 제목이 바뀜). 숨김 창이라 펼친 목록 자체는 사진에 안 찍혔다.
- 모델 칩은 넣지 않았다: rauha 는 모델을 등급별(설정 Models)로 정해 한 개로 보일 값이 없다. 대신 묻는 대상 칩을 둔다.

## 2026-12-15 바탕화면 델피: 누르면 빠른 창(허락·이어 묻기), 우클릭 할 일·메모·탭 바로가기, 할 일 탭 메모

`docs/design/desk-pet-upgrade.md` 의 남은 단계(2·4·5)를 그대로 구현했다.
- 델피를 누르면 델피 옆에 작은 창(`quick.html`, `main/pet/quick-panel.ts`)이 뜬다. 허락을 기다리는 것이 있으면 목록과 "Allow once / Deny"(질문 카드는 "Open in rauha"), 도는 일이 있으면 요청·마지막 줄과 입력칸(Enter 로 그 일에 이어 보냄). 둘 다 없으면 예전처럼 rauha 창(또는 화면 질문 답)을 연다.
- 허락 요청이 새로 오면 델피가 "허락이 필요해요! 저를 눌러 주세요." 하고 알린다.
- 우클릭에 "할 일 추가…", "메모 남기기…" — 같은 작은 창에서 한 줄(메모는 여러 줄)을 받아 할 일 카드·메모로 넣는다.
- 우클릭 "탭 바로가기": 채팅·할 일·Git·Docker·DB·코드 탭 열기, Docker 실행 수 한 줄과 컨테이너별 시작·정지·재시작(1.5초 안에 못 읽으면 탭 열기만). 결과는 델피 말풍선으로 알린다. commit·push·DB 쓰기 같은 위험한 조작은 넣지 않았다.
- 할 일 탭에 "Memo" 하위 탭: 쓰기(Ctrl/⌘+Enter)·고치기·지우기. 저장은 앱 데이터 `memos.json`(`MemoService`, 엔티티 `MemoList`).
- 새 통로 `quick:*` 는 빠른 창에서 온 것만 받는다(`ipc-guard` 와 같은 `isSender` 확인). 허락 답은 once·deny 만 받는다.
- `IPC.followUp` 처리기 본문을 `followUpFn` 으로 빼서 빠른 창과 같이 쓴다(동작 같음).
- 시험: `memo.spec`, `memo-service.spec`, `quick-panel.spec`, `pet-tools.spec`. `yarn typecheck` 오류 0, `yarn test` 539개 파일 6599개 통과(16개 건너뜀), `yarn build` 통과(quick 번들 생성 확인).
- 안 한 것: git fetch 가벼운 조작(작업 폴더에 레포가 여럿일 수 있어 어느 레포를 fetch 할지 정하지 않았다. Git 탭 열기만 있다). 실제 화면에서 빠른 창·메뉴 모습은 Electron 을 띄워 보지 않았다.

## 2026-12-15 업데이트가 한 번에 안 되던 것·진행 창 깜빡임, 델피 찡그림, 델피 먼저 나오기, 세션 아끼는 지침

- 맥 업데이트가 한 번에 안 되고 몇 번 다시 눌러야 하던 것: `update-swap.log` 에 `cp: ... fcopyfile failed: Unknown error: 1000` 이 파일마다 찍히고 `실패 copy` 로 끝났다(12-15 18:04, 11-22 13:24). 두 번 다 다음 시도에서 성공했다. 교체 스크립트의 복사를 `cp -R` 에서 `ditto` 로 바꾸고, 실패하면 2초 쉬고 세 번까지 다시 한다(`shared/update-install.ts`). 오류 1000 의 근본 원인(dmg 마운트 직후 읽기 문제로 보임)은 확정하지 못했고, 재시도로 사용자가 다시 누르지 않게 했다.
- 진행 창이 깜빡이던 것: 내려받는 조각마다(1MB 미만, 실측 시험에서 1281번) 진행을 보내고, 모달은 받을 때마다 창 내용을 통째로 다시 만들었다. 설치기는 1%가 바뀔 때만 알리고(`installer.ts`), 모달은 모양이 같으면 글과 막대만 바꾼다(`update-modal.ts`).
- 바탕화면 델피가 마우스를 그냥 둔 상태에서도 찡그리던 것: 끄는 동안 창이 커서를 늦게 따라가 커서가 창 밖으로 나가면 `mouseleave` → 마우스를 바탕화면으로 흘려보냄 → 놓는 신호를 놓쳐 최대 60초 동안 커서를 따라다니며 찡그렸다. 끄는 동안에는 흘려보내지 않고(`passesMouseThrough`), 버튼이 이미 떼어진 채 움직이면 끌기를 끝낸다.
- 바탕화면 델피를 켜면 고른 캐릭터와 상관없이 델피(카페 지배인)가 먼저 "안녕하세요! 델피예요." 하고 나오고, 6초 뒤 테마에서 고른 캐릭터로 바뀌며 교대 인사를 한다(고른 캐릭터가 델피면 인사 없음).
- 지배인 지침(`prompts/direct.md`)에 세션 아끼기 항목 추가: 시험은 한 스크립트로·출력 `cut`, 디스크 전체 검색 금지(`mdfind`), `claude -p` 시험은 `--bare`/`--strict-mcp-config`, 큰 검증 묶음은 팀원 한 명에게 한 번에, `&&` 뒤 파일 생성 확인, 문서 작업이 검증으로 커지면 비용을 먼저 알리고 범위를 묻기. 할 일 탭 카드 "세션 사용량 줄이기"(12-15)의 체크리스트 7개다.
- 시험: `update-install.spec`(ditto·세 번 재시도), `installer.spec`(작은 조각에도 진행 101번 이하), `pet-drag.spec`, `desk-pet.spec`(델피 먼저·교대), `direct-prompt.spec`. 재시도 루프는 가짜 `ditto`(두 번 실패 후 성공)로 직접 돌려 확인.

## 2026-12-15 바탕화면 델피: 테마·대표 캐릭터 반영, 끌어서 옮기기

- 바탕화면 델피가 캐릭터 테마를 바꿔도 항상 카페 지배인으로 나오던 문제를 고쳤다. 원인은 `renderer/pet.ts` 가 테마(`cafe`)와 역할(`intake`)을 코드에 고정해 둔 것이었다. 이제 main 이 설정의 `characterSet` 과 새 설정 `deskPetRoles` 를 `PetView` 로 밀어 주고, 설정에서 바꾸면 바로 반영된다.
- 설정에 `deskPetRoles`(테마 id → 역할 id)를 추가했다. 설정 화면의 Character theme 아래 "Desktop character" 에서 테마마다 고른다. 안 고른 테마는 지배인 자리(`intake`)다. 모르는 테마·이상한 역할은 저장할 때 버린다.
- 마우스로 델피를 끌 수 있다. 4px 이상 움직이면 끌기, 그보다 작으면 클릭으로 본다(`shared/pet-drag.ts`). 끌려가는 동안과 놓은 뒤 약 1.5초는 찡그린(걱정 표정+땀방울, `stuck`) 모습이고, 그 뒤 다시 돌아다닌다. 놓는 신호를 놓쳐도 60초 뒤에는 스스로 놓는다.
- 끄는 동안의 위치는 renderer 가 아니라 main 이 커서 좌표(`screen.getCursorScreenPoint`)를 읽어 따라간다(창이 커서보다 늦어도 놓치지 않게).
- 시험: `desk-pet.spec`(끌기·놓기·보정·무시·시간 제한), `pet-drag.spec`, `settings.spec`(deskPetRoles). `yarn typecheck` 오류 0, `yarn test` 535개 파일 6573개 통과(16개 건너뜀).
- 아직 안 한 것: 클릭하면 열리는 간단한 허가·대화 창, 우클릭 할 일·메모(메모 탭), 우클릭 탭 조작. 설계는 `docs/design/desk-pet-upgrade.md`.
- 직접 눈으로 확인하지 못한 것: 실제 화면에서 끌기·찡그림 모습(Electron 창을 띄워 보지 않았다). 투명 창에서 마우스 놓기 신호가 창 밖에서도 오는지는 실행해 봐야 안다.
