import type { ApprovalSummary } from './approval-summary.js';
import type { AskView } from './ask-card.js';
import type { ChangeReview } from './branch-impact.js';
import type { RuleView } from './rules-form.js';
import type { FolderKind } from './folder-kind.js';
import type { RepoStatus } from './git-status.js';
import type { GitApi } from './git-api.js';
import type { CheckpointApi } from './checkpoint-api.js';
import type { Settings } from './settings.js';
import type { Effort, MemberDefaults, MemberSetting, Tier, TeamSettingsJson } from './team-settings.js';
import type { CommandBookJson } from './command-dto.js';
import type { UpdateView } from './update-record.js';
import type { MemoApi, RecordsApi, TodoApi } from './data-api.js';
import type { ClaudeHistoryApi } from './claude-history-ipc.js';
import type { ExternalAiApi } from './external-ai-ipc.js';
import type { MyWorkApi } from './my-work-ipc.js';
import type { InterviewApi } from './interview-ipc.js';
import type { BlogApi } from './blog-dto.js';
import type { CodeApi } from './code-api.js';
import type { TerminalApi } from './terminal-api.js';
import type { ApiApi } from './api-ipc.js';
import type { DbApi } from './db-api.js';
import type { ConnectorApi } from './connector-api.js';
import type { PluginApi } from './plugin-api.js';
import type { DockerApi } from './docker-api.js';
import type { VpnApi } from './vpn-api.js';
import type { NotebookApi } from './notebook-api.js';
import type { AwsApi } from './aws-api.js';
import type { LoginView } from './claude-login.js';
import type { AccountCheck } from './account-state.js';
import type { DefaultRuleView, DefaultVariant, InfraRisk } from '@rauha/core/jobs';
import type { ConversationResetResult } from './conversation-reset.js';
import { type Job, type JobBoard, type JobStatus, type MemberRole } from '@rauha/core/jobs';
import { ROLE_LABEL } from './role-labels.js';

/** main ↔ 화면 IPC 채널. 화면은 이 채널로만 main과 이야기한다. */
export const IPC = {
  submit: 'job:submit',
  stop: 'job:stop',
  /** 같은 질문을 깊게 다시 답해 달라("더 깊게") */
  deeper: 'job:deeper',
  /** 한도에 걸려 멈춘 작업을 한도가 풀리면 다시 맡기기 / 취소 / 지금 예약 목록, main → 화면: 예약이 바뀜 */
  retryAtReset: 'job:retry-at-reset',
  retryCancel: 'job:retry-cancel',
  retriesNow: 'job:retries-now',
  retries: 'job:retries',
  /** 화면 → main: 끝난(또는 도는) 작업에 이어서 묻기(답장·후속 질문). 같은 레포에서 앞 맥락을 붙인 새 작업 */
  followUp: 'job:follow-up',
  /** main → 화면: 작업판이 바뀔 때마다 보낸다 */
  board: 'job:board',
  /** 화면 → main: 지금 작업판을 한 번 달라(화면을 새로 열 때) */
  boardNow: 'job:board-now',
  /** main → 화면: 허락을 기다리는 요청 목록이 바뀔 때마다 */
  approvals: 'approval:list',
  approvalsNow: 'approval:list-now',
  /** 화면 → main: 허락 요청에 답한다 */
  approvalAnswer: 'approval:answer',
  /** 화면 → main: 허락 요청 하나의 변경 검토(diff·main/qa 영향)를 git으로 계산해 달라 */
  approvalReview: 'approval:review',
  /** 규칙 탭: 목록 · 더하기 · 지우기 */
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  usageGet: 'usage:get',
  /** 채팅 탭: 레포의 앞 대화(와 이어 일할 파일 목록)를 비운다. 기억·지식·사용자 파일은 그대로 */
  conversationReset: 'conversation:reset',
  /** 화면 → main: 앱을 켠 뒤 지난 채팅 말풍선(끝난 일, 돌던 일은 중단됨)을 달라 */
  chatHistoryNow: 'chat:history-now',
  /** 화면 → main: /clear 처럼 화면만 비울 때 저장된 말풍선 기록도 비운다 */
  chatHistoryClear: 'chat:history-clear',
  accountsList: 'accounts:list',
  folderPick: 'folder:pick',
  /** 설정·첫 실행: 최근 작업 폴더가 디스크에 아직 있는지 / 목록에서 하나 빼기 */
  recentFoldersCheck: 'folder:recent-check',
  recentFoldersForget: 'folder:recent-forget',
  /** 하루 기억: 오늘 기록 줄, 기록 지우기, 기록 폴더 열기 */
  dayMemoryToday: 'day-memory:today',
  dayMemoryClear: 'day-memory:clear',
  dayMemoryOpen: 'day-memory:open',
  reposList: 'repos:list',
  /** git 탭: 함수 이름(고정 목록) + 레포 루트 + 인자를 한 채널로 보낸다 */
  gitCall: 'git:call',
  /** 명령어 탭: 명령 모음 읽기 · 저장 */
  commandsGet: 'commands:get',
  commandsSave: 'commands:save',
  /** 규칙 탭의 기본 규칙: 목록 · 끄기/고치기/되돌리기 */
  defaultRulesList: 'rules:defaults',
  defaultRulesApply: 'rules:defaults-apply',
  /** 팀 설정: 읽기 · 바꾸기 */
  teamGet: 'team:get',
  teamApply: 'team:apply',
  rulesDraft: 'rules:draft',
  /** 사용자 말에서 배운 답변 취향: 목록 · 하나 지우기 */
  styleList: 'style:list',
  styleForget: 'style:forget',
  rulesList: 'rules:list',
  rulesAdd: 'rules:add',
  rulesRemove: 'rules:remove',
  rulesUpdate: 'rules:update',
  /** main → 화면: 알림을 눌러 그 작업의 팀 상세를 열어 달라 */
  openJob: 'ui:open-job',
  /** main → 화면: 앱 메뉴(Cmd+,)에서 탭을 열어 달라. NEW_TASK_TAB 이면 채팅을 열고 입력칸에 커서 */
  openTab: 'ui:open-tab',
  /** main → 화면: 전체 화면에 들어가거나 나왔다(맥 신호등이 사라지는 때) */
  fullScreen: 'ui:fullscreen',
  /** 화면 → main: 터미널 rauha 실행 파일을 찾는다 / 확인받은 것만 지운다 */
  terminalFind: 'terminal:find',
  terminalRemove: 'terminal:remove',
  /** 새 버전 알림: 상태 읽기(main → 화면 푸시도 같은 이름) · 지금 확인 · 내려받기 열기 · 나중에 */
  updateState: 'update:state',
  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateDismiss: 'update:dismiss',
  updateInstall: 'update:install',
  updateCancel: 'update:cancel',
  /** Claude 로그인: 상태 읽기 · 로그인 시작 · 취소 · (main → 화면) 진행 상태 푸시 */
  authStatus: 'auth:status',
  authLogin: 'auth:login',
  authCancel: 'auth:cancel',
  authState: 'auth:state',
  /** 진단 정보 복사: main이 상태를 모아 가린 마크다운을 클립보드에 넣는다 */
  diagnosticsCopy: 'diagnostics:copy',
} as const;

/** 단계 막대 한 칸. 지나온 단계는 done, 지금 단계는 now. */
export interface StepView {
  readonly label: string;
  readonly state: 'done' | 'now';
}

export interface NoteView {
  readonly role: MemberRole | null;
  readonly roleName: string | null;
  readonly message: string;
  readonly at: string;
  /** 메인 Claude 작업에서 지배인이 넘긴 팀원 줄(동시에 넘겨도 지배인에게 받은 것으로 말한다) */
  readonly fromLead?: boolean;
}

export interface JobView {
  readonly id: string;
  readonly request: string;
  readonly status: JobStatus;
  readonly stopReason: string | null;
  readonly queuedAt: string;
  readonly endedAt: string | null;
  /** 지금 일하는 팀원(없으면 null) */
  readonly role: MemberRole | null;
  readonly roleName: string | null;
  /** 방에 서 있는 캐릭터들: 일에 나온 팀원(많아야 셋, 오래된 순). 아직 없으면 팀장 하나. */
  readonly cast: readonly MemberRole[];
  readonly steps: readonly StepView[];
  /** 가장 최근 한 줄 */
  readonly lastLine: string | null;
  readonly result: string | null;
  /** 답 아래 "더 깊게" 버튼을 보일지(가볍게 답한 질문만) */
  readonly canGoDeeper: boolean;
  /** 깊게 답했지만 저장소 정보를 아직 못 읽은 채였다 */
  readonly knowledgeMissing: boolean;
  /** 팀원이 찾아본 도구 한 줄("Grep 3 · Read 5"). 쓰지 않았으면 null이라 화면에 안 보인다. */
  readonly toolsLine: string | null;
  /** 팀원 보고를 그대로 답으로 썼으면 그 팀원(답 카드를 그 얼굴로). 팀장이 답했으면 없다. */
  readonly answeredBy?: MemberRole;
  /** 이 일이 세션 한도를 얼마나 썼는지("Session: +2%"). 모르면 없다. */
  readonly sessionLine?: string;
  readonly notes: readonly NoteView[];
  /** 이어진 작업이면 처음 태스크 id(그 태스크 대화에 쌓인다), 아니면 null */
  readonly thread: string | null;
  /** 태스크 안에서 이어 물었으면 true: Main 에 새 카드로 띄우지 않고 그 태스크 대화 아래로 */
  readonly inTask: boolean;
}

/** 이어진 작업 → 처음 태스크(main 이 기억한다) */
export interface ThreadLink {
  readonly root: string;
  readonly inTask: boolean;
}

export interface BoardView {
  readonly jobs: readonly JobView[];
  readonly running: number;
  readonly waiting: number;
  readonly queued: number;
  readonly limit: number;
}

/** 허락 요청 하나(화면용). 정리(summary)와 원본 명령을 함께 보낸다. */
export interface ApprovalView {
  readonly id: string;
  readonly jobId: string;
  readonly role: MemberRole;
  readonly roleName: string;
  readonly tool: string;
  /** 원본 명령이나 파일 경로 */
  readonly detail: string;
  readonly reason: string;
  readonly at: string;
  readonly summary: ApprovalSummary;
  /** 운영 팀원이 함께 낸 인프라 위험도(없으면 null → 모름) */
  readonly risk: InfraRisk | null;
  /** 분석의 질문 카드(방향 고르기·계획 승인)이면 그 내용. 허락 요청이면 null */
  readonly ask: AskView | null;
}

/**
 * 허락 화면의 네 버튼과 질문 카드의 답. 질문 카드에서 revise는 고칠 점, pick은 보여 준 방향 중 하나,
 * custom은 직접 쓴 방향, goOn은 방향 비교까지만 하던 분석을 설계·계획까지 이어 달라는 뜻이다.
 */
export type ApprovalChoice =
  | { readonly kind: 'once' }
  | { readonly kind: 'job' }
  | { readonly kind: 'revise'; readonly note: string }
  | { readonly kind: 'deny' }
  | { readonly kind: 'pick'; readonly id: string; readonly reason: string; readonly goOn: boolean }
  | { readonly kind: 'custom'; readonly text: string; readonly reason: string; readonly goOn: boolean }
  | { readonly kind: 'proceed' }
  | { readonly kind: 'stop' };

/** preload가 화면에 열어 주는 API(window.rauha) */
export interface RauhaApi {
  /** images: 채팅에 붙인 이미지 바이트(png·jpg·webp, 3장·5MB 이하). main이 다시 검사한다. */
  submit(text: string, images?: readonly Uint8Array[]): Promise<JobView | null>;
  stop(id: string): void;
  /** 끝난 작업의 질문을 깊게 다시 묻는 새 작업을 만든다 */
  goDeeper(id: string): Promise<JobView | null>;
  /** 한도에 걸려 멈춘 작업을 한도가 풀리면(rauha 가 켜져 있는 동안) 같은 요청으로 다시 맡긴다 */
  retryAtReset(id: string): Promise<{ readonly ok: true; readonly at: string } | { readonly ok: false; readonly error: string }>;
  cancelRetry(id: string): Promise<void>;
  /** 작업 id → 다시 맡길 시각(ISO) */
  retriesNow(): Promise<Readonly<Record<string, string>>>;
  onRetries(listener: (retries: Readonly<Record<string, string>>) => void): void;
  /** 작업 id 에 이어서 묻는다(같은 레포, 앞 요청·결과를 맥락으로). 받지 못하면 null */
  followUp(parentId: string, text: string, inTask?: boolean): Promise<JobView | null>;
  onBoard(listener: (board: BoardView) => void): void;
  boardNow(): Promise<BoardView>;
  onApprovals(listener: (list: readonly ApprovalView[]) => void): void;
  approvalsNow(): Promise<readonly ApprovalView[]>;
  answerApproval(id: string, choice: ApprovalChoice): void;
  /** 코드 허락의 정리: 바뀐 파일·diff·보호 브랜치별 영향. 레포를 알 수 없으면 null */
  reviewApproval(id: string): Promise<ChangeReview | null>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: SettingsPatch): Promise<Settings>;
  /** 구독 사용률(%)과 초기화 시각. 아직 못 읽었으면 null */
  getUsage(): Promise<UsageView | null>;
  /** 앞 대화 초기화. root가 null이면 작업 폴더의 레포 전부 */
  resetConversation(root: string | null): Promise<ConversationResetResult>;
  /** 앱을 켠 뒤 복원할 지난 채팅 말풍선 */
  chatHistoryNow(): Promise<readonly JobView[]>;
  /** 저장된 말풍선 기록을 비운다(/clear) */
  clearChatHistory(): Promise<void>;
  listAccounts(): Promise<AccountsView>;
  /** 폴더 고르기 창을 연다. 취소하면 null */
  pickFolder(): Promise<string | null>;
  /** 최근 작업 폴더(설정에 저장된 것만)가 디스크에 아직 있는지. 경로 → 있음 */
  recentFolderStatus(): Promise<Readonly<Record<string, boolean>>>;
  /** 최근 폴더 목록에서 하나를 뺀다(작업 폴더는 그대로) */
  forgetRecentFolder(path: string): Promise<Settings>;
  /** 하루 기억: 오늘 기록("09:02–09:40 Slack · #dev" 줄들), 전부 지우기, 기록 폴더 열기 */
  dayMemory: { today(): Promise<readonly string[]>; clear(): Promise<void>; open(): Promise<void> };
  listRepos(): Promise<readonly RepoRow[]>;
  /** git 탭: 앱이 아는 레포에서만 순수 git 명령을 돌린다(모델 호출 없음) */
  readonly git: GitApi;
  /** 끝난 작업의 변경 보기·파일 되돌리기·Undo the undo·브랜치 버리기 */
  readonly checkpoint: CheckpointApi;
  getCommands(): Promise<CommandBookJson>;
  /** 명령 모음을 저장한다(깨진 항목은 빠진 채 저장된 모양을 돌려준다) */
  saveCommands(book: CommandBookJson): Promise<CommandBookJson>;
  listDefaultRules(): Promise<readonly DefaultRuleView[]>;
  applyDefaultRule(op: DefaultRuleOp): Promise<DefaultRulesResult>;
  getTeam(): Promise<TeamView>;
  applyTeam(op: TeamOp): Promise<TeamResult>;
  /** 말로 적은 규칙을 sonnet 한 번으로 정리한 초안. 사용자가 확인해야 규칙이 된다. */
  draftRule(sentence: string): Promise<DraftResult>;
  /** 사용자 말에서 배운 답변 취향(지금 따르는 것) · 하나 지우기 */
  listStyle(): Promise<readonly StyleView[]>;
  forgetStyle(id: string): Promise<readonly StyleView[]>;
  listRules(): Promise<readonly RuleView[]>;
  /** 규칙을 더한다. 규칙이 안 맞으면 이유를 돌려준다(저장하지 않는다). */
  addRule(rule: RuleView): Promise<RulesResult>;
  removeRule(id: string): Promise<readonly RuleView[]>;
  /** 같은 번호의 규칙을 제자리에서 고친다 */
  updateRule(rule: RuleView): Promise<RulesResult>;
  onOpenJob(listener: (jobId: string) => void): void;
  onOpenTab(listener: (tab: string) => void): void;
  onFullScreen(listener: (on: boolean) => void): void;
  /** 실행 중인 OS(darwin·win32·linux). 단축키 표기와 창 모양에 쓴다. */
  readonly platform: string;
  findTerminalRauha(): Promise<readonly TerminalRauhaView[]>;
  /** Claude Code 에 등록한 명령(~/.claude/commands, 작업 폴더 .claude/commands)을 펼친 글. 없으면 null */
  claudeCommand(name: string, args: string): Promise<string | null>;
  removeTerminalRauha(paths: readonly string[]): Promise<readonly string[]>;
  readonly update: UpdateApi;
  readonly todo: TodoApi;
  readonly memo: MemoApi;
  /** rauha 노트(기억·항상 룰): 규칙 탭에서 보고 지운다 */
  readonly notebook: NotebookApi;
  readonly records: RecordsApi;
  /** 이 컴퓨터의 Claude Code 대화 내역(rauha 밖에서 한 대화 포함, 읽기만) */
  readonly claudeHistory: ClaudeHistoryApi;
  /** Kiro · ChatGPT(Codex) 한 번 묻기와 로그인 */
  readonly externalAi: ExternalAiApi;
  /** 이력서용 내 작업(여러 git 계정 커밋 모으기 · 이력서 초안) */
  readonly myWork: MyWorkApi;
  /** 면접관 패널(내 작업으로 평가·대화) */
  readonly interview: InterviewApi;
  /** 기록 탭의 블로그 글: 가림 이름 받기·초안 쓰기(모델 한 번)·.md 저장 */
  readonly blog: BlogApi;
  /** 코드 탭: 파일 탐색·읽기·저장(main이 한다) */
  readonly code: CodeApi;
  /** 코드 탭 아래 터미널 칸 */
  readonly terminal: TerminalApi;
  /** API 탭: 요청 보내기(main이 보낸다)·컬렉션·환경·기록·가져오기/내보내기 */
  readonly api: ApiApi;
  /** Docker 탭: docker CLI 로 컨테이너·이미지·볼륨·네트워크·compose 를 보고 다룬다(main이 부른다) */
  readonly docker: DockerApi;
  /** DB 탭: SQLite 파일을 열어 테이블·행·쿼리를 본다(main이 자식 프로세스에서 돌린다) */
  readonly db: DbApi;
  /** AWS 탭: .ovpn 으로 VPN 연결(OpenVPN), AWS 프로필 확인·SSO 로그인 */
  readonly vpn: VpnApi;
  readonly aws: AwsApi;
  readonly auth: AuthApi;
  /** 설정 → 커넥터: 노션·컨플루언스 같은 원격 MCP 를 연결한다(로그인은 시스템 브라우저, 토큰은 Claude Code 가 둔다) */
  readonly connectors: ConnectorApi;
  /** 설정 → 플러그인·스킬: Claude Code 의 플러그인 명령을 대신 누른다(마켓플레이스·설치·켜기·끄기·지우기) */
  readonly plugins: PluginApi;
  /** 진단 정보(가린 마크다운)를 모아 클립보드에 복사한다. 문제가 생겼을 때 개발자에게 붙여 넣으려는 것 */
  copyDiagnostics(): Promise<DiagnosticsResult>;
}

/** 진단 정보 복사 결과. copied는 클립보드에 실제로 넣었는지(확인용 실행에서는 넣지 않는다). */
export type DiagnosticsResult = { readonly ok: true; readonly copied: boolean; readonly lines: number; readonly markdown: string } | { readonly ok: false; readonly error: string };

/** 앱 안 Claude 로그인 API. 로그인할 계정은 main이 설정에서 정한다(화면이 경로를 보내지 않는다). */
export interface AuthApi {
  /** 지금 계정의 로그인 상태: 누구로 로그인됨 / 로그인 안 됨 / 확인 못 함(이유). 토큰은 다루지 않는다. */
  check(): Promise<AccountCheck>;
  /** 로그인을 시작한다(브라우저가 열린다). 바로 지금 상태를 돌려주고, 끝나면 onState로 알린다. */
  login(): Promise<LoginView>;
  cancel(): void;
  onState(listener: (view: LoginView) => void): void;
}

/** 새 버전 알림 API. 내려받을 주소는 화면이 보내지 않는다(main이 검증한 것만 연다). */
export interface UpdateApi {
  state(): Promise<UpdateView>;
  check(): Promise<UpdateView>;
  /** 브라우저로 설치 파일 내려받기를 연다. 열 주소가 없으면 false */
  download(): Promise<boolean>;
  dismiss(): Promise<UpdateView>;
  /** 앱 안에서 내려받아 설치하고 다시 켠다(설치본에서만). 시작하지 못하면 false */
  install(): Promise<boolean>;
  /** 모달의 취소·닫기: 내려받는 중이면 멈추고 받은 파일을 지운다. 실패 화면·지난 시도 알림이면 치운다. 설치 단계에서는 아무것도 안 한다. */
  cancel(): Promise<UpdateView>;
  onState(listener: (view: UpdateView) => void): void;
}

export type SettingsPatch = Partial<Omit<Settings, 'notify'>> & { notify?: Partial<Settings['notify']> };

export interface UsageWindowView {
  readonly percent: number;
  readonly resetsAt: string | null;
}

/** 구독 한도. 돈(달러)이 아니라 %로만 보인다. */
export interface UsageView {
  readonly session: UsageWindowView | null;
  readonly weekly: UsageWindowView | null;
}

export interface AccountsView {
  readonly names: readonly string[];
  /** 설정에서 고른 계정(없으면 null = 폴더 규칙) */
  readonly selected: string | null;
}

/** 코드 탭 레포 노드·git 탭·할 일 탭이 쓰는 레포 한 줄 */
export interface RepoRow {
  readonly name: string;
  readonly root: string;
  readonly relative: string;
  readonly kind: FolderKind;
  readonly status: RepoStatus | null;
  /** 지금 이 폴더에서 일하는(끝나지 않은) 작업 수 */
  readonly working: number;
  /** 그중 worktree에서 도는 작업 수(같은 레포에 먼저 도는 일이 있어서 따로 일하는 것) */
  readonly worktrees: number;
}

/** 화면에 보이는 답변 취향 하나(사용자 말에서 배운 것) */
export interface StyleView {
  readonly id: string;
  readonly text: string;
  readonly quote: string;
  readonly topic: string;
  readonly weight: number;
  readonly lastAt: string;
}

export type DraftResult = { readonly ok: true; readonly draft: Omit<RuleView, 'id'> } | { readonly ok: false; readonly error: string };

/** 기본 규칙에 하는 일: 켜고 끄기 · 글과 찾을 글 고치기 · 하나 되돌리기 · 모두 되돌리기 */
export type DefaultRuleOp =
  | { readonly kind: 'toggle'; readonly id: string; readonly enabled: boolean }
  | { readonly kind: 'edit'; readonly id: string; readonly text: string; readonly variants: readonly DefaultVariant[] }
  | { readonly kind: 'restore'; readonly id: string }
  | { readonly kind: 'restoreAll' };

export type DefaultRulesResult = { readonly ok: true; readonly rules: readonly DefaultRuleView[] } | { readonly ok: false; readonly error: string };

/** 팀 설정 화면의 팀원 한 줄 정보(코어가 아는 것) */
export interface TeamMemberInfo {
  readonly role: MemberRole;
  /** 맡은 일 이름(예: 리뷰어) */
  readonly title: string;
  readonly stage: string | null;
  /** 회사 부서 이름(예: 콘텐츠부). 작업 흐름 팀원은 null */
  readonly department: string | null;
  /** 작업 흐름에 꼭 필요해서 끌 수 없다 */
  readonly required: boolean;
  readonly defaults: MemberDefaults;
}

export interface TeamView {
  readonly settings: TeamSettingsJson;
  readonly members: readonly TeamMemberInfo[];
}

/** 팀 설정에 하는 일: 팀원 한 칸 바꾸기(null은 기본값으로) · 팀원 하나 기본값 · 모두 기본값 */
export type TeamOp =
  | { readonly kind: 'change'; readonly role: MemberRole; readonly patch: { readonly enabled?: boolean; readonly tier?: Tier | null; readonly effort?: Effort | null; readonly tools?: readonly string[] | null; readonly extraInstruction?: string | null; readonly name?: string | null; readonly character?: string | null } }
  | { readonly kind: 'reset'; readonly role: MemberRole }
  | { readonly kind: 'resetAll' };

export type TeamResult = { readonly ok: true; readonly view: TeamView } | { readonly ok: false; readonly error: string };

export type { MemberSetting };

export type RulesResult = { readonly ok: true; readonly rules: readonly RuleView[] } | { readonly ok: false; readonly error: string };

/** 첫 실행에서 사용자에게 보여 줄 터미널 rauha 실행 파일 한 줄 */
export interface TerminalRauhaView {
  readonly path: string;
  readonly entry: string;
}

const CAST_MAX = 3;

/** 기록에 나온 단계 이름을 순서대로(같은 단계는 한 번). 끝난 작업은 모두 done, 아니면 마지막이 now. */
/**
 * 메인 채팅 Claude(direct)는 사용자에게 메인 칸 얼굴(팀장, 카페 테마의 지배인)이다.
 * 화면에서는 팀장으로 그려야 무대에 서고, 팀원에게 넘기는 장면이 이어진다.
 */
export function leadRole(role: MemberRole): MemberRole;
export function leadRole(role: MemberRole | null): MemberRole | null;
export function leadRole(role: MemberRole | null): MemberRole | null {
  return role === 'direct' ? 'intake' : role;
}

export function stepsOf(job: Job): readonly StepView[] {
  const labels: string[] = [];
  for (const note of job.notes) {
    const stage = note.role === null ? null : ROLE_LABEL[leadRole(note.role)].stage;
    if (stage !== null && labels[labels.length - 1] !== stage && !labels.includes(stage)) labels.push(stage);
  }
  return labels.map((label, i) => ({ label, state: !job.isOver && i === labels.length - 1 ? 'now' : 'done' }));
}

export function castOf(job: Job): readonly MemberRole[] {
  const seen: MemberRole[] = [];
  for (const note of job.notes) {
    const role = leadRole(note.role);
    if (role !== null && !seen.includes(role)) seen.push(role);
  }
  // 팀장(지배인)은 늘 무대에 서고, 그 옆에 최근에 일한 팀원들(넘겨받은 팀원이 많아도 팀장이 밀려나지 않게)
  if (!seen.includes('intake')) return seen.length === 0 ? ['intake'] : seen.slice(-CAST_MAX);
  return ['intake', ...seen.filter((r) => r !== 'intake').slice(-(CAST_MAX - 1))];
}

export function jobView(job: Job, link: ThreadLink | null = null): JobView {
  const role = leadRole(job.activeRole);
  // 메인 Claude 작업이면 팀원은 모두 지배인이 넘긴 것(팀원끼리 넘기는 /work 흐름과 다르다)
  const byLead = job.notes.some((n) => n.role === 'direct');
  return {
    id: job.id,
    request: job.request,
    status: job.status,
    stopReason: job.stopReason,
    queuedAt: job.queuedAt,
    endedAt: job.endedAt,
    role,
    roleName: role === null ? null : ROLE_LABEL[role].name,
    cast: castOf(job),
    steps: stepsOf(job),
    lastLine: job.lastNote?.message ?? null,
    result: job.result,
    canGoDeeper: job.resultMeta.canGoDeeper,
    knowledgeMissing: job.resultMeta.knowledgeMissing,
    toolsLine: job.resultMeta.toolsLine ?? null,
    ...(job.resultMeta.answeredBy !== undefined ? { answeredBy: job.resultMeta.answeredBy } : {}),
    notes: job.notes.map((n) => {
      const r = leadRole(n.role);
      const fromLead = byLead && n.role !== null && n.role !== 'direct';
      return { role: r, roleName: r === null ? null : ROLE_LABEL[r].name, message: n.message, at: n.at, ...(fromLead ? { fromLead } : {}) };
    }),
    thread: link?.root ?? null,
    inTask: link?.inTask ?? false,
  };
}

/** sessionLine: 일마다 세션을 얼마나 썼는지 한 줄(SessionMeter). 모르면 null 이라 줄을 붙이지 않는다. */
export function boardView(board: JobBoard, links: ReadonlyMap<string, ThreadLink> = new Map(), sessionLine: (id: string) => string | null = () => null): BoardView {
  return {
    jobs: board.jobs.map((j) => {
      const view = jobView(j, links.get(j.id) ?? null);
      const line = sessionLine(j.id);
      return line === null ? view : { ...view, sessionLine: line };
    }),
    ...board.counts(),
    limit: board.limit,
  };
}
