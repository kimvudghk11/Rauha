import { randomInt, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, homedir, release, userInfo } from 'node:os';
import { basename, join, resolve as resolvePath } from 'node:path';
import { CLAUDE_HISTORY_IPC } from '../shared/claude-history-ipc.js';
import { ClaudeHistoryService } from './history/claude-history-service.js';
import { EXTERNAL_AI_IPC } from '../shared/external-ai-ipc.js';
import { ExternalAiService } from './ai/external-ai-service.js';
import { MY_WORK_IPC } from '../shared/my-work-ipc.js';
import { GitAccounts, resumeNote, summarizeWork, type WorkCommit } from '../shared/my-work.js';
import { INTERVIEW_IPC, type WorkFacts } from '../shared/interview-ipc.js';
import { approvalNotice, jobOverNotice, limitNotice } from '../shared/notice-text.js';
import { NEW_TASK_TAB } from '../shared/ui-commands.js';
import { isLimitStop, LimitRetries, retryTime } from '../shared/limit-retry.js';
import { workFacts } from '../shared/hiring-banter.js';
import { hiringInputOf } from '../shared/hiring-input.js';
import { HiringHistory } from '../shared/hiring-history.js';
import { scanMyWork, scanRepoStacks } from './git/my-work-service.js';
import { GithubWorkService, type RemoteWork } from './github/github-work-service.js';
import { accessSync, constants as fsConstants, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, Notification, powerMonitor, safeStorage, screen, shell, Tray, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import { trayView } from './platform/tray-menu.js';
import { UnreadBadge } from '../shared/unread-badge.js';
import { bitmapPixels, recolored, redDotBitmap, withNewBadge, withRedDot } from '../shared/red-dot.js';
import { DefaultRuleSet, DefaultRulesDto, DomainError, summarizeMeeting, type MeetingSummary, askInterviewer, COMPANIES, companyOf, discoverRepos, draftBlog, draftCommit, draftPostings, draftResume, draftRule, evaluateCompany, extractStyle, INDUSTRY_ROLES, MarketDto, researchMarket, STAGES, LANGUAGE_POLICY_LABEL, type JobPosting, type Market, FileRuleStore, loadSecretPolicy, PromptLibrary, readPlanUsage, projectEnv, RuleBook, RuleBookDto, type PlanUsage, type TodoCard } from '@rauha/core';
import { JobRunner } from '@rauha/core/jobs';
import { replaceRule, ruleSizeError, type RuleView } from '../shared/rules-form.js';
import { boardView, jobView, IPC, type ThreadLink, type ApprovalChoice, type DiagnosticsResult, type RepoRow, type SettingsPatch } from '../shared/ipc.js';
import { canWork, claudeMdApplies, DEFAULT_SETTINGS, forgetRecentFolder, updateSettings, type Settings } from '../shared/settings.js';
import { followUpPrompt, followUpText, threadOfTurns, threadTeam } from '../shared/follow-up.js';
import { ROLE_INFO, type MemberRole } from '@rauha/core/jobs';
import { SettingsStore } from './settings-store.js';
import { CommandStore } from './command-store.js';
import { applyTeamOp, TeamSettingsStore, teamView } from './team-settings-store.js';
import { TeamSettings } from '../shared/team-settings.js';
import { DefaultRulesStore, applyDefaultRuleOp } from './default-rules-store.js';
import { scanWorkFolder } from './workspace/scan.js';
import { addWorktree, cleanupLeftovers, finishWorktree, initRepo, insideRepo, isRepoTop } from './workspace/git-worktree.js';
import { carryFiles } from './workspace/carry-files.js';
import { ConversationResetDto, type ConversationResetResult } from '../shared/conversation-reset.js';
import { RepoConversations } from './team/repo-conversations.js';
import { WorktreeLedger } from './workspace/worktree-ledger.js';
import { ReleaseWaits } from './workspace/stopped-holder.js';
import { dispatchGit } from './git/git-dispatch.js';
import { ghCliToken, GithubActionsClient } from './github/actions-client.js';
import { followCi, pushedCommit, upstreamOf, type PushedCommit } from './github/ci-after-push.js';
import { GitFailure } from './git/git-run.js';
import { CHECKPOINT_IPC } from '../shared/checkpoint-api.js';
import { dispatchCheckpoint } from './team/checkpoint-dispatch.js';
import { RepoGate } from './git/repo-gate.js';
import { reviewChanges } from './team/git-review.js';
import { Approvals } from './team/approvals.js';
import { answerFor, approvalView } from './team/approval-view.js';
import { accountNames, composeSession, liveProfileResolver, profileResolver } from './team/compose.js';
import { instantReply } from './team/instant-reply.js';
import { fakeTeam, fakeUsage } from './team/fake-team.js';
import { parseTarget, type TargetFolder } from './team/target.js';
import { WorkMode } from '../shared/work-mode.js';
import { resolveMentions } from './team/mention-context.js';
import { AttachmentStore, type StagedImages } from './team/attachment-store.js';
import { StyleStore } from './style/style-store.js';
import { ImageUploadDto, type ImageUpload } from '../shared/image-attach.js';
import { AskPanel } from './ask/ask-panel.js';
import { ScreenAsk } from './ask/screen-ask.js';
import { captureCursorDisplay, openScreenPermissionSettings } from './ask/screen-capture.js';
import { ASK_IPC, isAskChannel } from '../shared/ask-ipc.js';
import { isMeetingChannel } from '../shared/meeting-ipc.js';
import { meetingMenu } from '../shared/meeting/meeting-menu.js';
import type { MeetingView } from '../shared/meeting/meeting-view.js';
import { MeetingFiles } from './meeting/meeting-files.js';
import { MeetingService } from './meeting/meeting-service.js';
import { MeetingWindow } from './meeting/meeting-window.js';
import { registerMeetingIpc } from './meeting/meeting-ipc-main.js';
import { LocalTranscriber } from './voice/local-transcriber.js';
import { ActivityRecorder } from './activity/activity-recorder.js';
import { ActivityFiles, localDay, meetingNotesSince } from './activity/activity-files.js';
import { windowsForegroundReader } from './activity/foreground-win.js';
import { macForegroundReader } from './activity/foreground-mac.js';
import { dayLogText } from '../shared/activity/activity-log.js';
import type { CaptureOutcome } from '../shared/screen-ask.js';
import { withAttachments } from '../shared/file-mention.js';
import type { CodeFiles } from './code/code-files.js';
import { teamWork, type TeamIo, type TeamSession } from './team/team-work.js';
import { appMenuTemplate, quitWhenAllClosed, windowChrome } from './platform/app-menu.js';
import { claudeBinaryPath, fallbackWorkDir, promptsDir as resolvePromptsDir, type ResourceEnv } from './platform/resources.js';
import { displayKey, parseWindowFile, isAutomatedRun, placeOnDisplay, restoreBounds, testDisplay, type Rect } from './platform/window-state.js';
import { adoptShellPath } from './platform/shell-path.js';
import { findTerminalRauha, removeTerminalRauha, type TerminalRauhaFile } from './platform/terminal-rauha.js';
import { AppVersion } from '../shared/app-update.js';
import { UpdateService, type FetchLike } from './update/update-service.js';
import { FileUpdateStore } from './update/update-store.js';
import { fakeInstaller, fakeReleases } from './update/fake-releases.js';
import { canWriteDir, FileAttemptStore } from './update/update-files.js';
import { createInstaller } from './update/installer.js';
import { ClaudeLogin } from './auth/claude-login.js';
import { AppLog } from './diagnostics/app-log.js';
import { collectSnapshot } from './diagnostics/collect.js';
import { startupFailure } from './diagnostics/startup-failure.js';
import { startsAsNewProject, workFolderProblem } from '../shared/work-folder.js';
import { DiagnosticReport, Redactor } from '../shared/diagnostics.js';
import type { AccountCheck } from '../shared/account-state.js';
import type { UpdateView } from '../shared/update-record.js';
import { UsageService } from './usage/usage-service.js';
import { registerUsageIpc, toUsageView } from './usage/usage-ipc.js';
import { USAGE_IPC } from '../shared/usage-api.js';
import { READ_EVERY_MS } from '../shared/usage-freshness.js';
import { SessionMeter } from '../shared/session-meter.js';
import type { JobBoard } from '@rauha/core/jobs';
import { measureTyping } from './measure-typing.js';
import { DATA_IPC } from '../shared/data-api.js';
import { registerWorkbench } from './workbench-ipc.js';
import { registerApiIpc } from './api/api-ipc.js';
import { FAKE_TEST_MODEL } from './api/api-test-fake.js';
import { planTestCases, suggestFixes } from './api/api-test-model.js';
import { autoApiCheck } from './api/auto-api-check.js';
import { autoApiDeps } from './api/auto-api-wire.js';
import { registerDockerIpc } from './docker/docker-ipc.js';
import { registerAwsIpc } from './vpn/aws-ipc.js';
import { registerDbIpc } from './db/db-ipc.js';
import type { DbService } from './db/db-service.js';
import { linkRepoDatabase } from './db/team-db.js';
import { registerBlogIpc } from './blog/blog-ipc.js';
import { registerConnectorIpc } from './connectors/connector-ipc.js';
import type { ConnectorService } from './connectors/connector-service.js';
import { registerPluginIpc } from './plugins/plugin-ipc.js';
import type { PluginService } from './plugins/plugin-service.js';
import { summarizeRequest } from '../shared/approval-summary.js';
import { TodoStore } from './data/todo-store.js';
import { MemoService } from './data/memo-service.js';
import { QuickPanel } from './pet/quick-panel.js';
import { quickInput, type QuickInput } from './pet/quick-command.js';
import { CommandBookDto } from '../shared/command-dto.js';
import { isQuickChannel, QUICK_IPC, quickAvatar, quickChat, quickJob, type QuickMode, type QuickView } from '../shared/quick-panel.js';
import { ACTION_LABEL, PET_TABS, petDockerMenu, type ContainerAction, type PetDocker } from '../shared/pet-tools.js';
import type { DockerService } from './docker/docker-service.js';
import type { JobView } from '../shared/ipc.js';
import { TodoService } from './data/todo-service.js';
import { NotebookService } from './data/notebook-service.js';
import { NOTEBOOK_IPC } from '../shared/notebook-api.js';
import { claudeMdRoot, expandClaudeMd } from '../shared/claude-md.js';
import { CLAUDE_COMMAND_IPC, claudeCommandPath, expandClaudeCommand } from '../shared/claude-commands.js';
import { RecordStore } from './data/record-store.js';
import { ChatHistoryStore } from './data/chat-history-store.js';
import { ChatHistoryKeeper } from './team/chat-history-keeper.js';
import { CheckpointStore } from './data/checkpoint-store.js';
import { CheckpointKeeper } from './team/checkpoint-keeper.js';
import { RecordService } from './data/record-service.js';
import { decisionOf, JobTrail } from './team/job-trail.js';
import { askCardFlow } from './team/ask-flow.js';
import { newlyChanged, snapshotChanges } from './team/changed-files.js';
import { recordInputOf } from './team/record-input.js';
import { externalUrlOf, isAppPage } from '../shared/navigation-guard.js';
import { guardIpcMain, isPetChannel, isTrustedSender } from './ipc-guard.js';
import { DeskDelfi } from './pet/desk-delfi.js';
import { readWav16k } from './voice/wav.js';

/** VS Code Dark Modern 바탕색. 창이 그려지기 전 번쩍이지 않게 같은 색으로 연다. */
const BACKGROUND = '#1f1f1f';

/** 기본 브라우저로는 https 주소만 연다(다른 방식·사용자 정보가 든 주소는 조용히 버린다). */
const openSafe = async (url: string): Promise<void> => {
  // 열 때는 사용자가 넘긴 글이 아니라 파싱해서 다듬은 주소를 쓴다
  const safe = externalUrlOf(url);
  if (safe !== null) await shell.openExternal(safe);
};

let window: BrowserWindow | null = null;
/** 바탕화면을 돌아다니는 델피(앱이 준비되면 만든다) */
let deskDelfi: DeskDelfi | null = null;
/** 단축키로 화면을 찍어 묻는 떠 있는 질문 창(앱이 준비되면 만든다) */
let askPanel: AskPanel | null = null;
let quickPanel: QuickPanel | null = null;
let quickMode: QuickMode = 'home';
let quickSession: string | null = null;
let quickNotice: string | null = null;
let quickPending = 0;
let followUpFn: ((parentId: unknown, raw: unknown, inTask: unknown) => JobView | null) | null = null;
let dockerRef: DockerService | null = null;
let screenAsk: ScreenAsk | null = null;
/** 회의 비서(받아쓰기 → 요약 + 내 할 일). 앱이 준비되면 만든다 */
let meeting: MeetingService | null = null;
let meetingWindow: MeetingWindow | null = null;
/** 하루 기억: 맨 앞 창의 앱·제목을 이 PC 에 7일(설정에서 켤 때만) */
let activityFiles: ActivityFiles;
let activityRecorder: ActivityRecorder | null = null;

// 모든 IPC(handle·on)는 우리 창의 최상위 앱 화면에서 온 것만 받는다. 이 아래에서 등록하는 채널(다른 파일이 ipcMain 을 받아 등록하는 것 포함)이 모두 해당된다.
// 'pet:' 통로는 바탕화면 델피 창에서 온 것만 받는다(그 창은 다른 통로를 쓸 수 없다).
guardIpcMain(ipcMain, (event, channel) => {
  if (isPetChannel(channel)) return deskDelfi?.isSender(event) === true;
  if (isAskChannel(channel)) return askPanel?.isSender(event) === true;
  if (isQuickChannel(channel)) return quickPanel?.isSender(event) === true;
  if (isMeetingChannel(channel)) return meetingWindow?.isSender(event) === true;
  const e = event as IpcMainInvokeEvent;
  const frame = e.senderFrame ?? null;
  return isTrustedSender({ fromWindow: window !== null && e.sender === window.webContents, frameUrl: frame?.url, isTopFrame: frame !== null && frame.parent === null }, window?.webContents.getURL() ?? '');
});
// 이 앱이 만드는 모든 화면(webContents)에서: 웹뷰 붙이기와 서버 리다이렉트로 옮겨 가는 것을 막는다
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('will-redirect', (event, url) => {
    if (!isAppPage(url, contents.getURL())) {
      event.preventDefault();
      void openSafe(url).catch(() => undefined);
    }
  });
});
/** 한도 알림을 마지막으로 띄운 단계(90% 근처 / 다 씀). 같은 단계는 한 번만 알린다. */
let limitNotified: 'near' | 'full' | null = null;

/** 앱 오류 로그: 처리 안 된 오류와 화면(renderer)의 콘솔 error를 가려서 최근 200줄 + userData/logs/app.log에 쌓는다. 진단 정보 복사가 쓴다. */
const userName = (): string => {
  try {
    return userInfo().username;
  } catch {
    return basename(homedir());
  }
};
const appLog = new AppLog({ dir: join(app.getPath('userData'), 'logs'), now: () => new Date(), redactor: Redactor.of(homedir(), userName()) });
const errorText = (error: unknown): string => (error instanceof Error ? (error.stack ?? error.message) : String(error));
// uncaughtExceptionMonitor는 지켜보기만 해서 Electron의 기본 오류 창 동작을 바꾸지 않는다
process.on('uncaughtExceptionMonitor', (error) => appLog.record('main', errorText(error)));
process.on('unhandledRejection', (reason) => {
  appLog.record('main', `처리 안 된 Promise 거절: ${errorText(reason)}`);
  console.error(reason);
});

/** 사용자 규칙(규칙 탭). 팀원이 도구를 부를 때마다 이 값을 읽으므로 고치면 바로 반영된다. */
const ruleStore = new FileRuleStore(join(homedir(), '.rauha', 'desktop', 'rules.json'));
let ruleBook: RuleBook = RuleBook.empty();
const defaultRulesStore = new DefaultRulesStore(join(homedir(), '.rauha', 'desktop', 'default-rules.json'));
let defaultRules = DefaultRuleSet.initial();
const teamStore = new TeamSettingsStore(join(homedir(), '.rauha', 'desktop', 'team.json'));
/** 팀 설정(팀원별 켜기·모델·도구·지시). 작업을 시작할 때마다 최신 값을 읽어 다음 작업부터 반영된다. */
let team = TeamSettings.initial();
/** 엔진이 읽는 규칙: 내 규칙 + 켜 둔 기본 규칙 */
const effectiveRules = (): RuleBook => RuleBook.of([...ruleBook.rules, ...defaultRules.toRules()]);

/** 확인용: 실제 Claude를 부르지 않고 가짜 팀으로 돈다(RAUHA_FAKE_TEAM=1). */
const FAKE = process.env['RAUHA_FAKE_TEAM'] === '1';

const home = homedir();
/** AWS 작업 팀원에게 붙일 지금 AWS 상태 한 줄. AWS 탭(registerAwsIpc)이 준비되면 채운다 */
let awsNowText: () => string = () => '';
/** 사용자 설정(작업 폴더·계정·알림·동시 실행 수 …). 시작할 때 파일에서 읽는다. */
const commandStore = new CommandStore(join(homedir(), '.rauha', 'desktop', 'commands.json'));
const settingsStore = new SettingsStore(join(homedir(), '.rauha', 'desktop', 'settings.json'));
let settings: Settings = DEFAULT_SETTINGS;

/** 작업 폴더: 환경 변수(확인용) → 설정에서 고른 폴더 → (개발) 실행한 폴더 / (설치본) 빈 폴더 */
const currentWorkDir = (): string => process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? fallbackWorkDir({ packaged: app.isPackaged, userDataPath: app.getPath('userData'), cwd: process.cwd() });

/** 확인용 실행(RAUHA_FAKE_TEAM)에서 모델 대신 돌려주는 블로그 초안 */
const FAKE_BLOG_DRAFT = (tone: string): string => `# 가짜 초안\n\n(${tone}) 모델을 부르지 않고 만든 글이에요.`;

/** 폴더가 지금 있는지(지워지거나 옮겨졌을 수 있다) */
function folderFacts(path: string): { exists: boolean; isDirectory: boolean } {
  try {
    return { exists: true, isDirectory: statSync(path).isDirectory() };
  } catch {
    return { exists: false, isDirectory: false };
  }
}

/** 일을 맡길 수 있는 폴더들: 작업 폴더 안의 레포. 레포가 없으면 작업 폴더 하나. */
function folders(): TargetFolder[] {
  const roots = discoverRepos(currentWorkDir());
  const list = roots.length > 0 ? roots : [currentWorkDir()];
  return list.map((root) => ({ name: basename(root), root }));
}

/** 설치본(asar 밖 resources)과 개발 실행 양쪽에서 파일을 찾는 데 쓰는 환경 */
const resourceEnv = (): ResourceEnv => ({ packaged: app.isPackaged, resourcesPath: process.resourcesPath, appPath: app.getAppPath(), exists: existsSync });

/** 프롬프트 폴더: 환경 변수 → 설치본 resources/prompts → 개발 저장소의 prompts/. */
const promptsDir = (): string => resolvePromptsDir(resourceEnv(), process.env['RAUHA_PROMPTS_DIR']);

/** Claude Code 실행 파일(SDK의 플랫폼 패키지). 설치본은 asar 밖에서 찾는다. */
const claudeExecutable = (): string | undefined => claudeBinaryPath(resourceEnv(), process.platform, process.arch) ?? undefined;

/** 구독 한도를 읽는 유일한 곳(상태 줄·설정·새 작업 판단이 같은 값을 받는다). 확인용 가짜 팀 실행에서는 읽지 않는다. */
const usage = new UsageService({
  read: async () => {
    if (FAKE) return fakeUsage();
    const profile = (await profileResolver(home, settings.account))(currentWorkDir());
    return readPlanUsage({ ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, undefined, claudeExecutable());
  },
  now: () => Date.now(),
  onChange: (snap) => {
    window?.webContents.send(USAGE_IPC.changed, toUsageView(snap));
    const notice = limitNotice({ session: snap.plan?.session ?? null, weekly: snap.plan?.weekly ?? null, now: new Date() });
    if (notice === null) limitNotified = null;
    else if (notice.level !== limitNotified && settings.notify.limit && Notification.isSupported()) {
      limitNotified = notice.level;
      showNotice(notice, null);
    }
    refreshTray();
  },
});

/** 같은 레포를 동시에 고치는 일이 서로의 변경을 망치지 않게 자리를 나눠 주는 장부(두 번째 작업부터 worktree) */
let ledger = WorktreeLedger.empty();
/** 멈춘 작업이 원래 폴더를 놓을 때까지 새 일이 잠깐 기다리게 한다(멈춤 직후 보낸 일이 worktree 로 가지 않게) */
const releaseWaits = ReleaseWaits.create();
const worktreeRoot = (): string => join(app.getPath('userData'), 'worktrees');

/** 작업 id → 그 작업이 일하는 레포 폴더(허락 화면의 diff·영향을 그 레포에서 계산한다) */
const jobRoots = new Map<string, string>();

const approvals = new Approvals({
  newId: () => randomUUID(),
  now: () => new Date().toISOString(),
  onChange: (pending) => {
    window?.webContents.send(IPC.approvals, pending.map((p) => approvalView(p, settings.protectedBranches)));
    refreshTray();
    refreshQuick();
  },
});

/** 허락이 새로 오면 Windows 알림으로도 알린다. 누르면 그 작업의 팀 상세(정리 보기)로 간다. */
function notifyApproval(jobId: string, headline: string, kind: 'approval' | 'choice' = 'approval'): void {
  if (!settings.notify.choice || !Notification.isSupported() || window?.isFocused() === true) return;
  const notice = approvalNotice({ kind, headline, request: runnerRef?.board.find(jobId)?.request ?? null, waiting: approvals.pending().length });
  showNotice(notice, jobId);
}

/** 떠 있는 알림. 참조가 없으면 가비지 수거되어 눌러도 click 이 오지 않는다(Windows) */
const liveNotices = new Set<Notification>();

/** 알림을 띄우고, 누르면 창을 앞으로(닫혀 있으면 새로 열고) 그 작업으로 간다 */
function showNotice(notice: { title: string; body: string }, jobId: string | null): void {
  const n = new Notification({ title: notice.title, body: notice.body });
  liveNotices.add(n);
  const drop = () => liveNotices.delete(n);
  n.on('click', () => {
    drop();
    showFromTray(jobId === null ? null : { job: jobId });
  });
  n.on('close', drop);
  n.on('failed', drop);
  n.show();
}

/** 확인용: 진짜 팀을 조립만 해 본다(팀원을 부르지 않으니 한도를 쓰지 않는다). RAUHA_SMOKE_COMPOSE=1 */
async function smokeCompose(): Promise<void> {
  const sentence = process.env['RAUHA_SMOKE_DRAFT'];
  if (sentence !== undefined) {
    // 확인용: 규칙 말로 적기 정리를 한 번 돌려 본다(sonnet 한 번)
    const profile = (await profileResolver(home, null))(currentWorkDir());
    console.log(JSON.stringify(await draftRule(sentence, { ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, claudeExecutable())));
    app.quit();
    return;
  }
  const prompts = await PromptLibrary.load(promptsDir());
  const profileFor = await profileResolver(home, settings.account);
  const controller = new AbortController();
  const root = currentWorkDir();
  const session = composeSession(
    { home, prompts, profileFor, plan: () => null, claudeExecutable: claudeExecutable() },
    root,
    { progress: { step: () => undefined }, ask: async () => ({ kind: 'deny', note: null }), user: { interactive: false, choose: async () => 0, confirmFact: async () => ({ kind: 'unsure' }), pickPast: async () => null }, signal: controller.signal },
  );
  console.log(JSON.stringify({ composed: typeof session.handle, root, prompts: promptsDir() }));
  app.quit();
}

/** 레포의 앞 대화가 가리키는 파일(원래 폴더에 커밋 안 한 채 있는 것)을 새 worktree로 복사한다. 원래 폴더는 건드리지 않는다. */
async function carryPreviousFiles(root: string, worktree: string): Promise<void> {
  const profile = (await profileResolver(home, settings.account))(root);
  const conversation = await RepoConversations.under(profile.sessionsDir(home)).open(root);
  const paths = (conversation.base?.carried ?? []).map(([path]) => path);
  if (paths.length > 0) await carryFiles(root, worktree, paths, loadSecretPolicy(root));
}

/** 코드 탭과 같은 파일 읽기 길(작업 폴더 밖·비밀 파일·링크 검사 포함). 채팅의 @파일 언급을 읽을 때 쓴다. */
let codeFiles: CodeFiles | null = null;

/** 확인용 가짜 팀 세션: 진짜와 같은 체크포인트 기록을 남긴다(RAUHA_FAKE_EDIT=1 이면 가짜 팀이 작업 폴더 파일을 바꾼다) */
function fakeSession(io: TeamIo, jobId: string, request: string): TeamSession {
  const root = currentWorkDir();
  jobRoots.set(jobId, root);
  trail.repo(jobId, basename(root));
  const inner = fakeTeam(io, request, root);
  return {
    handle: async (input, depth) => {
      await checkpoints.begin(jobId, { repoRoot: root, cwd: root, place: 'repo' });
      try {
        return await inner.handle(input, depth);
      } finally {
        await checkpoints.finishInPlace(jobId);
      }
    },
  };
}

async function startRunner(): Promise<JobRunner> {
  let work;
  if (FAKE) {
    work = teamWork({ newSession: (io, job) => fakeSession(io, job.id, job.request), askUser: (jobId, request) => askWithNotice(jobId, request), askCard: (jobId, payload, signal) => askCard(jobId, payload, signal) });
  } else {
    const prompts = await PromptLibrary.load(promptsDir());
    // 작업마다 지금 고른 계정으로(설정에서 바꾸면 다음 작업부터 바로 그 계정)
    const resolveProfile = await liveProfileResolver(home);
    const profileFor = (root: string) => resolveProfile(root, settings.account);
    work = teamWork({
      newSession: (io, job) => {
        const all = folders();
        // 기본은 원문 그대로 Claude(고른 폴더에서), /work 로 시작할 때만 팀 흐름(레포 하나에서 테스트 먼저·구현·리뷰)
        const mode = WorkMode.of(job.request);
        const target = parseTarget(mode.text, all);
        // 고른 폴더가 작업 자리다. @이름으로 하위 폴더를 직접 골랐을 때만 그리로 옮긴다(이름순 첫 레포로 가지 않는다).
        // 팀 흐름은 레포 하나가 있어야 해서, 글에 나온 레포 → 레포가 하나뿐이면 그 레포 → 고른 폴더 순으로 정한다.
        const picked = mode.team || target.explicit ? target.folder : null;
        const teamNeedsRepo = mode.team && picked === null && all.length > 1;
        // 이어서 묻기는 앞 작업과 같은 자리에서
        const root = followRoot.get(job.id) ?? picked?.root ?? (mode.team && all.length === 1 ? all[0]!.root : currentWorkDir());
        jobRepoRoots.set(job.id, root);
        let note: string | null = null;
        let apiNote: string | null = null;
        const fallbacks = new Set<string>();
        return {
          note: () => [...fallbacks, ...(apiNote === null ? [] : [apiNote]), ...(note === null ? [] : [note])].join('\n') || null,
          handle: async (_input, depth) => {
            // "ㅎㅇ"·"고마워" 같은 인사는 작업 폴더 준비(git·체크포인트)도 없이 바로 답한다(몇 초씩 걸리던 것)
            const instant = instantReply(target.text, { depth, followUp: followContext.has(job.id), images: jobImages.has(job.id) });
            if (instant !== null) return instant;
            const problem = workFolderProblem(root, folderFacts(root));
            if (problem !== null) throw new Error(problem);
            if (teamNeedsRepo && !followRoot.has(job.id) && !(await isRepoTop(root))) return { kind: 'notice', message: `팀 흐름(/work)은 레포 하나에서 해요. 어느 레포인지 @이름으로 알려 주세요: ${all.map((f) => `@${f.name}`).join(', ')}` };
            // 빈 폴더에서 "만들어 줘"로 시작하면 git 저장소로 시작해 준다(사용자 파일이 있는 폴더는 건드리지 않는다)
            const repoHere = await insideRepo(root);
            if (startsAsNewProject({ ...folderFacts(root), insideRepo: repoHere, entries: readdirSync(root) })) await initRepo(root).catch(() => undefined);
            // 같은 레포에 두 번째로 오는 작업은 자기 worktree에서 일한다(첫 작업은 원래 폴더). git 이 아닌 상위 폴더는 함께 원래 폴더에서
            // 저장소 맨 위가 아닌 폴더(여러 레포를 담은 상위 폴더, 홈 전체가 저장소인 PC)는 worktree·변경 기록·되돌리기를 하지 않는다:
            // 바깥 저장소(홈 전체)의 git 상태를 이 일의 변경으로 잡거나 되돌리지 않게
            const repoTop = await isRepoTop(root);
            // 멈춤 직후 보낸 일: 멈춘 작업이 원래 폴더를 아직 놓지 않았으면 놓을 때까지(길어도 10초) 기다렸다가 원래 폴더를 쓴다
            await releaseWaits.untilStoppedLeaves(ledger.originalHolder(root), (id) => runner.board.find(id)?.isOver ?? true, 10_000);
            const claim = ledger.claim(job.id, root, () => join(worktreeRoot(), `${basename(root)}-${job.id.slice(0, 8)}`), repoTop);
            ledger = claim.ledger;
            if (claim.place.kind === 'original') releaseWaits.hold(job.id);
            const cwd =claim.place.kind === 'worktree' ? claim.place.path : root;
            jobRoots.set(job.id, cwd);
            trail.repo(job.id, basename(root));
            let before: Map<string, string> | null = null;
            try {
              if (claim.place.kind === 'worktree') {
                await addWorktree(root, cwd);
                // worktree는 HEAD에서 만들어져 앞 업무가 남긴 커밋 안 한 파일이 없다 → 앞 대화가 가리키는 파일만(비밀·링크 제외) 복사해 이어 일하게 한다
                await carryPreviousFiles(root, cwd).catch(() => undefined);
              }
              before = repoTop ? await snapshotChanges(cwd) : null;
              // 되돌리기·변경 보기를 위한 기준(HEAD·시작 때 파일 상태). worktree 작업은 그 브랜치가 체크포인트다.
              if (repoTop) await checkpoints.begin(job.id, { repoRoot: root, cwd, place: claim.place.kind === 'worktree' ? 'worktree' : 'repo' });
              // 채팅에 붙인 이미지: 팀원은 이 임시 폴더만 읽을 수 있고(Read), 요청 앞에 그 경로를 적어 준다
              const staged = jobImages.get(job.id);
              const session = composeSession({ direct: true, notebook: notebookService, claudeMd: claudeMdText, addTodo: addOneTodo, home, addTodos: addChatTodos, openTodos: openChatTodos, dayLog: dayLogFor, ...(FAKE ? {} : { actions: actionsClient }), prompts, profileFor, plan: () => usage.current().plan, claudeExecutable: claudeExecutable(), rules: effectiveRules, roleOverrides: () => team.overrides(), analysis: () => settings.analysisFlow, models: () => settings.models, styleNotes: () => styleStore.promptBlock(), awsNow: () => awsNowText(), onFallback: (line) => fallbacks.add(line), readRoots: staged === undefined ? [] : [staged.dir], connectors: () => connectorService?.servers() ?? { servers: {}, tools: [], names: [] }, plugins: () => pluginService?.loads() ?? [], database: (repo) => (dbService === null ? Promise.resolve(null) : linkRepoDatabase(repo, dbService)) }, cwd, io, root, { workspaceRoot: currentWorkDir(), repos: all, also: picked !== null ? target.also : [] });
              const mentioned = codeFiles === null ? [] : await resolveMentions(target.text, codeFiles);
              // 이어서 묻기면 앞 작업 맥락을 붙인 글을 넘긴다
              const ask = followContext.get(job.id) ?? target.text;
              // 팀이 push 하면 그 커밋의 CI 를 뒤에서 지켜본다(작업 전 원격 추적 커밋과 비교)
              const upstreamBefore = FAKE ? null : await upstreamOf(cwd);
              const outcome = await session.handle(withAttachments(mentioned, staged?.paths ?? [], ask), mode.team ? 'team' : depth);
              const pushed = FAKE ? null : await pushedCommit(cwd, upstreamBefore).catch(() => null);
              if (pushed !== null) void watchPushedCi(pushed);
              // 팀이 API 를 만들거나 고쳤으면 rauha 가 알아서 불러 보고, 실패하면 같은 팀이 한 번 고친다(작업 폴더가 정리되기 전에)
              if (!FAKE && outcome.kind === 'work' && outcome.outcome.status === 'complete') apiNote = await checkApis(job.id, io, cwd, outcome.outcome.changedInRun, session).catch(() => null);
              return outcome;
            } finally {
              // 바뀐 파일은 worktree를 정리(브랜치로 남김)하기 전에 읽는다. 알아내지 못하면 기록하지 않는다.
              const after = before === null ? null : await snapshotChanges(cwd);
              if (before !== null && after !== null) trail.files(job.id, newlyChanged(before, after));
              await checkpoints.finishInPlace(job.id);
              const released = ledger.release(job.id);
              ledger = released.ledger;
              releaseWaits.left(job.id);
              if (released.worktree !== null) {
                const branch = await finishWorktree(root, released.worktree, job.id, job.request).catch(() => null);
                await checkpoints.finishBranch(job.id, branch);
                if (branch !== null) note = `같은 레포에서 다른 일이 함께 돌고 있어서 따로 작업했어요. 고친 내용은 브랜치 ${branch}에 있어요.`;
              }
            }
          },
        };
      },
      askUser: (jobId, request) => askWithNotice(jobId, request),
      askCard: (jobId, payload, signal) => askCard(jobId, payload, signal),
    });
    // 한도는 평소 25초마다, 설정을 열 때·창에 초점이 올 때·일이 끝날 때 읽는다(읽는 곳은 usage 하나).
    void usage.refresh('interval');
    setInterval(() => void usage.refresh('interval'), READ_EVERY_MS).unref();
  }
  const runner: JobRunner = JobRunner.start({
    work,
    limit: settings.concurrency,
    // 이어서 묻기는 id 가 생기는 순간 묶음을 붙인다: submit 이 바로 판 소식을 보내므로 그 전에 있어야 Main 에 카드가 잘못 뜨지 않는다
    newId: () => {
      const id = randomUUID();
      if (nextThread !== null) threads.set(id, nextThread);
      nextThread = null;
      return id;
    },
    now: () => new Date().toISOString(),
    // 화면에는 "예상하지 못한 오류 (메시지)" 한 줄만 보이므로, 어디서 났는지 찾을 수 있게 스택을 데이터 폴더에 남긴다(1MB 넘으면 새로)
    onFailure: (job, error) => {
      const file = join(dataDir, 'errors.log');
      const stack = error instanceof Error ? (error.stack ?? error.message) : String(error);
      const entry = `--- ${new Date().toISOString()} job=${job.id}\nrequest: ${job.request.slice(0, 200).replace(/\s+/g, ' ')}\n${stack}\n`;
      try {
        const big = existsSync(file) && statSync(file).size > 1024 * 1024;
        if (big) writeFileSync(file, entry);
        else appendFileSync(file, entry);
      } catch {
        // 기록하지 못해도 일은 멈춘 것으로 보인다
      }
    },
    onChange: (board) => {
      lastBoard = board;
      meterJobs(board);
      const view = boardView(board, threads, (id) => sessionMeter.line(id));
      window?.webContents.send(IPC.board, view);
      refreshTray(board.jobs);
      deskDelfi?.observe(board.jobs.map((j) => ({ id: j.id, over: j.isOver, done: j.status === 'done' })));
      screenAsk?.boardChanged((id) => view.jobs.find((j) => j.id === id) ?? null);
      refreshQuick();
      void chatHistoryReady.then(() => chatHistory.observe(view.jobs));
      for (const job of board.jobs) {
        if (!job.isOver) continue;
        onJobOver(job);
        approvals.closeJob(job.id);
        if (!doneNotified.has(job.id)) {
          doneNotified.add(job.id);
          notifyDone(job);
        }
      }
    },
  });
  return runner;
}

const doneNotified = new Set<string>();

/** 일마다 세션을 얼마나 썼는지: 일이 돌기 시작할 때와 끝날 때 한도를 읽어 차이를 결과 카드에 붙인다(모델 호출 없음). */
let sessionMeter = SessionMeter.empty();
const SETTLE_AFTER_MS = 120_000;
let lastBoard: JobBoard | null = null;
const meterStarted = new Set<string>();
const meterFinished = new Set<string>();
const sessionPercent = (s: { readonly plan: PlanUsage | null }): number | null => s.plan?.session?.percent ?? null;
function meterJobs(board: JobBoard): void {
  for (const job of board.jobs) {
    if (job.status !== 'queued' && !meterStarted.has(job.id)) {
      meterStarted.add(job.id);
      // 끝난 채로 처음 보이는 일(기록에서 되살림 등)은 시작값이 없어서 재지 않는다
      if (job.isOver) continue;
      sessionMeter = sessionMeter.start(job.id, sessionPercent(usage.current()));
      void usage.refresh('job-start').then((s) => {
        // 읽는 사이에 끝났으면 시작값은 처음 값 그대로 둔다
        if (!meterFinished.has(job.id)) sessionMeter = sessionMeter.restart(job.id, sessionPercent(s));
      });
    }
    if (job.isOver && meterStarted.has(job.id) && !meterFinished.has(job.id)) {
      meterFinished.add(job.id);
      void usage.refresh('job-over').then((s) => {
        sessionMeter = sessionMeter.finish(job.id, sessionPercent(s));
        if (lastBoard !== null && sessionMeter.line(job.id) !== null) window?.webContents.send(IPC.board, boardView(lastBoard, threads, (id) => sessionMeter.line(id)));
      });
      // 한도 값은 끝난 뒤에도 늦게 오른다(+11% 로 보인 일이 나중에 +14% 만큼 오름). 조금 뒤 한 번 더 읽어 늦게 잡힌 몫을 넣는다
      // ponytail: 한 번만 다시 읽는다. 늦게 반영되는 시간이 이보다 길면 SETTLE_AFTER_MS 를 늘리거나 한 번 더 읽는다
      setTimeout(() => {
        void usage.refresh('job-over').then((s) => {
          const before = sessionMeter.line(job.id);
          sessionMeter = sessionMeter.settle(job.id, sessionPercent(s));
          if (lastBoard !== null && sessionMeter.line(job.id) !== before) window?.webContents.send(IPC.board, boardView(lastBoard, threads, (id) => sessionMeter.line(id)));
        });
      }, SETTLE_AFTER_MS);
    }
  }
}

/** 할 일·기록(앱 데이터 폴더의 JSON 파일). 기록은 이 PC에만 둔다. 확인용으로 RAUHA_DATA_DIR로 폴더를 바꿀 수 있다. */
const dataDir = process.env['RAUHA_DATA_DIR'] ?? join(homedir(), '.rauha', 'desktop');
activityFiles = new ActivityFiles(join(dataDir, 'activity'));
/** 설정 → 커넥터(노션·컨플루언스 …). 앱이 뜬 뒤 등록된다. */
let connectorService: ConnectorService | null = null;
/** 설정 → 플러그인·스킬. 앱이 뜬 뒤 등록된다. */
let pluginService: PluginService | null = null;
/** DB 탭의 저장한 연결. 팀원 DB 도구가 레포에 맞는 연결을 여기서 찾는다. 앱이 뜬 뒤 등록된다. */
let dbService: DbService | null = null;
/** 채팅에 붙인 이미지의 임시 자리(앱 데이터 폴더). 작업 폴더·저장소에는 두지 않고, 일이 끝나면 지운다. */
const attachments = new AttachmentStore(join(dataDir, 'attachments'));
/** 지금 계정의 Claude 설정 폴더(CLAUDE_CONFIG_DIR) */
const accountConfigDir = async (): Promise<string | null> => (await profileResolver(home, settings.account))(currentWorkDir()).agentEnv(home)['CLAUDE_CONFIG_DIR'] ?? null;
/**
 * 사용자 말에서 배운 답변 취향(스타일 그래프). 팀원 프롬프트에 붙고, 계정 CLAUDE.md 의 rauha 구역과 settings.json language 에 반영된다.
 * 확인용 실행(가짜 팀)에서는 모델을 부르지 않고 계정 파일도 건드리지 않는다.
 */
const styleStore = new StyleStore(join(dataDir, 'style-graph.json'), {
  extract: async (said) => (FAKE ? [] : extractStyle(said, { ...(process.env as Record<string, string>), ...(await profileResolver(home, settings.account))(currentWorkDir()).agentEnv(home) }, claudeExecutable(), settings.models.sonnet)),
  configDir: () => (FAKE ? null : accountConfigDir()),
  now: () => new Date().toISOString(),
});
/** 보낸 말에서 취향을 배운다(뒤에서, 일을 막지 않게). 취향 신호가 없는 말은 모델을 부르지 않는다 */
const learnStyle = (said: string): void => void styleStore.learnFrom(said).catch(() => false);
const jobImages = new Map<string, StagedImages>();
const todoService = new TodoService({
  store: new TodoStore(join(dataDir, 'todos.json')),
  newId: () => randomUUID(),
  now: () => new Date().toISOString(),
  submit: (text) => submitJob(text),
  onChange: (list) => window?.webContents.send(DATA_IPC.todoChanged, list),
});
/** 룰·CLAUDE.md 같은 글 파일 읽기(작은 글만, 못 읽으면 null) */
function readSmallText(path: string): string | null {
  try {
    if (statSync(path).size > 400_000) return null;
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}
/** rauha 노트(기억·항상 룰): 작업 폴더가 아니라 데이터 폴더에 남아 모든 팀원 호출에 붙는다 */
const memoService = new MemoService(join(dataDir, 'memos.json'), (memos) => window?.webContents.send(DATA_IPC.memoChanged, memos));
const notebookService = NotebookService.open({
  file: join(dataDir, 'notebook.json'),
  home,
  newId: () => randomUUID(),
  now: () => new Date().toISOString(),
  readText: readSmallText,
  onChange: (book) => window?.webContents.send(NOTEBOOK_IPC.changed, book),
});
/** 사용자의 Claude Code 지시(~/.claude/CLAUDE.md + @import). 팀원 호출마다 부르므로 20초 담아 둔다 */
let claudeMdCache: { at: number; text: string } | null = null;
function claudeMdText(): string {
  if (!claudeMdApplies(settings, currentWorkDir())) return '';
  if (claudeMdCache !== null && Date.now() - claudeMdCache.at < 20_000) return claudeMdCache.text;
  const text = expandClaudeMd(claudeMdRoot(home, existsSync), readSmallText, home).text;
  claudeMdCache = { at: Date.now(), text };
  return text;
}
/** 메인 채팅 Claude 의 add_todo: 할 일 탭에 카드 하나(여럿이면 체크리스트) */
async function addOneTodo(card: { readonly title: string; readonly note: string; readonly checklist: readonly string[] }): Promise<string> {
  const r = await todoService.apply({ kind: 'add', title: card.title, note: card.note, checklist: card.checklist.map((text) => ({ id: randomUUID(), text, done: false })) });
  if (!r.ok) throw new Error(r.error);
  return `할 일 탭에 카드 "${card.title}"를 넣었어요${card.checklist.length > 0 ? `(체크리스트 ${card.checklist.length}개)` : ''}.`;
}

/** 채팅 말풍선 기록: 앱을 다시 켜도 끝난 일의 요청·결과가 말풍선으로 돌아온다. 대화 초기화·/clear 때 비운다. */
const chatHistory = new ChatHistoryKeeper(new ChatHistoryStore(join(dataDir, 'chat-history.json')));
const chatHistoryReady = chatHistory.load().catch(() => undefined);
const recordService = new RecordService({
  store: new RecordStore(join(dataDir, 'records.json')),
  onChange: (book) => window?.webContents.send(DATA_IPC.recordsChanged, book),
});
/** 작업이 도는 동안 기록에 쓸 것(허락 결정·바뀐 파일·레포)을 모아 둔다 */
const trail = new JobTrail();
/** 작업 체크포인트(시작 기준·변경 목록)와 되돌리기 안전 백업: 앱 데이터 폴더 */
const checkpoints = new CheckpointKeeper({
  store: new CheckpointStore(dataDir),
  secretOf: (root) => {
    const policy = loadSecretPolicy(root);
    return (rel) => policy.isSecret(rel);
  },
  protectedBranches: () => settings.protectedBranches,
  newId: () => randomUUID(),
  now: () => new Date().toISOString(),
});
const checkpointsReady = checkpoints.load().catch(() => undefined);
const recorded = new Set<string>();
/** 분석의 질문 카드(방향 고르기·계획 승인): 허락 창구에 올리고, 고른 방향을 기록거리로 남긴다 */
const askCard = askCardFlow({
  approvals,
  trail,
  notify: (jobId, headline) => notifyApproval(jobId, headline, 'choice'),
  isOver: (jobId) => runnerRef?.board.find(jobId)?.isOver === true,
});

/** 팀(메인)에 일을 넘긴다. 폴더를 고르고 허락하기 전에는 일을 받지 않는다(엉뚱한 폴더에서 일하지 않게). 확인용 환경 변수가 있으면 건너뛴다. */
const submitReady = (): boolean => runnerRef !== null && (process.env['RAUHA_WORK_DIR'] !== undefined || FAKE || canWork(settings));
/** 이어서 묻기: 작업 id → 팀에 넘길 맥락 붙은 글 / 앞 작업의 레포 루트. 작업마다 레포 루트도 기억한다 */
const followContext = new Map<string, string>();
const followRoot = new Map<string, string>();
const jobRepoRoots = new Map<string, string>();
/** 이어진 작업 → 처음 태스크. 대화 기록에도 남아 앱을 다시 켜도 태스크 대화가 그대로 묶인다 */
const threads = new Map<string, ThreadLink>();
/** 바로 다음에 만들 작업에 붙일 묶음(followUp 이 submit 직전에 정한다) */
let nextThread: ThreadLink | null = null;
void chatHistoryReady.then(() => {
  for (const v of chatHistory.restored()) if (v.thread !== null) threads.set(v.id, { root: v.thread, inTask: v.inTask });
});

function submitJob(text: string): { id: string } | null {
  return submitReady() ? runnerRef!.submit(text) : null;
}

/** 끝난 작업을 기록으로 옮기고, 맡겨 둔 할 일을 끝/멈춤으로 바꾼다. 같은 작업은 한 번만 처리한다. */
function onJobOver(job: Parameters<typeof jobView>[0]): void {
  if (recorded.has(job.id)) return;
  recorded.add(job.id);
  const staged = jobImages.get(job.id);
  if (staged !== undefined) {
    jobImages.delete(job.id);
    void attachments.cleanup(staged.dir).catch(() => undefined);
  }
  // 허락을 닫는 답(작업 정리로 인한 거절)이 모두 들어온 뒤에 모은 것을 꺼낸다
  setTimeout(() => {
    const input = recordInputOf(jobView(job), trail.take(job.id), new Date().toISOString());
    if (input !== null) void recordService.capture(input);
  }, 0);
  void todoService.jobFinished(job.id, job.status === 'done' ? 'done' : 'stopped');
}

/** 작업이 끝나거나(내가 멈춘 것 말고) 멈추면 창이 가려져 있을 때만 알린다. 누르면 그 작업의 팀 상세로 간다. */
function notifyDone(job: Parameters<typeof jobView>[0]): void {
  if (!settings.notify.done || !Notification.isSupported() || window?.isFocused() === true) return;
  const notice = jobOverNotice({ request: job.request, status: job.status === 'done' ? 'done' : 'stopped', stopReason: job.stopReason, queuedAt: job.queuedAt, endedAt: job.endedAt, deep: job.deep, knowledgeMissing: job.resultMeta.knowledgeMissing });
  if (notice === null) return;
  const jobId = job.id;
  showNotice(notice, jobId);
}

function askWithNotice(jobId: string, request: Parameters<Approvals['ask']>[1]) {
  const answered = approvals.ask(jobId, request);
  const pending = approvals.pending().find((p) => p.jobId === jobId && p.request === request);
  if (pending !== undefined) notifyApproval(jobId, approvalView(pending, settings.protectedBranches).summary.headline);
  void answered.then((answer) => {
    // 작업이 끝나서 닫힌 허락(자동 거절)은 사용자가 정한 결정이 아니라서 기록하지 않는다
    if (runnerRef?.board.find(jobId)?.isOver === true) return;
    const { decision, note } = decisionOf(answer);
    trail.approval(jobId, { tool: request.tool, headline: summarizeRequest(request, settings.protectedBranches).headline, reason: request.reason, decision, note, at: new Date().toISOString() });
  });
  return answered;
}

/**
 * 팀 작업 뒤 자동 API 점검(바뀐 파일에 엔드포인트가 있을 때만). 실패가 있으면 같은 팀(같은 세션·같은 폴더)이 한 번 고치고 다시 점검한다.
 * 서버 띄우기·데이터를 바꾸는 케이스는 허락 카드로 묻고, 한 작업 안에서 같은 질문은 한 번만 묻는다. 결과 글에 붙일 줄을 돌려준다.
 */
async function checkApis(jobId: string, io: TeamIo, cwd: string, changed: readonly { readonly path: string; readonly kind: string }[], session: TeamSession): Promise<string | null> {
  const env = async (): Promise<Record<string, string>> => ({ ...(process.env as Record<string, string>), ...(await profileResolver(home, settings.account))(currentWorkDir()).agentEnv(home) });
  const allowed = new Set<string>();
  const deps = autoApiDeps({
    ask: async (detail, reason) => {
      if (allowed.has(detail)) return true;
      const ok = (await askWithNotice(jobId, { role: 'tester', tool: 'Bash', detail, reason })).kind !== 'deny';
      if (ok) allowed.add(detail);
      return ok;
    },
    say: (line) => io.progress.step(line, 'tester'),
    plan: async (prompt) => planTestCases(prompt, { model: settings.models.sonnet, env: await env(), claudeExecutable: claudeExecutable() }),
    fixes: async (prompt) => suggestFixes(prompt, { model: settings.models.sonnet, env: await env(), claudeExecutable: claudeExecutable() }),
  });
  const first = await autoApiCheck(deps, cwd, changed);
  if (first === null) return null;
  if (first.fixRequest === null || io.signal.aborted) return first.line;
  io.progress.step('API 점검에서 실패한 케이스를 넘겨받았어요. 같은 팀이 한 번 고칠게요', 'implementer');
  const fixed = await session.handle(first.fixRequest);
  if (fixed.kind !== 'work' || fixed.outcome.status !== 'complete') return `${first.line}\n실패한 케이스를 고치려 했지만 끝까지 못 했어요.`;
  const again = await autoApiCheck(deps, cwd, [...changed, ...fixed.outcome.changedInRun]).catch(() => null);
  return [first.line, '실패한 케이스를 같은 팀이 한 번 고쳤어요.', again === null ? '고친 뒤 다시 점검하지 못했어요.' : `다시 점검: ${again.line}`].join('\n');
}

/**
 * "투두 정리해줘": core 가 묶은 카드 하나를 할 일 탭(첫 칸)에 넣는다. 할 일이 여럿이면 그 카드의 체크리스트가 된다(할 일마다 카드를 만들지 않는다).
 */
async function addChatTodos(card: TodoCard): Promise<void> {
  const r = await todoService.apply({ kind: 'add', title: card.title, note: card.note, due: card.due, checklist: card.checklist.map((text) => ({ id: randomUUID(), text, done: false })) });
  if (!r.ok) throw new Error('할 일 탭에 넣지 못했어요.');
}

/** 할 일 탭의 끝나지 않은 할 일: 끝나지 않은 카드 제목과 그 카드들의 안 끝난 체크리스트 글(같은 할 일을 다시 넣지 않게) */
async function openChatTodos(): Promise<string[]> {
  const open = (await todoService.get()).items.filter((t) => t.completedAt === null);
  return open.flatMap((t) => [t.title, ...t.checklist.filter((c) => !c.done).map((c) => c.text)]);
}

/** CI 지켜보기용 GitHub 읽기(Actions 탭과 같은 방식: gh 로그인 토큰이 있으면 쓰고, 없으면 공개 저장소만·로그 없이) */
let ciClient: GithubActionsClient | null = null;

/** CI 감시와 팀원의 ci_runs·ci_log 도구가 함께 쓰는 GitHub 읽기(ETag 캐시를 나눠 써 요청 수를 아낀다) */
function actionsClient(): GithubActionsClient {
  ciClient ??= GithubActionsClient.create({ fetch: (u, i) => fetch(u, i), ghToken: ghCliToken, userAgent: `rauha/${app.getVersion()}` });
  return ciClient;
}

/**
 * 작업이 push 했으면 그 커밋의 GitHub Actions 를 뒤에서 지켜보고, 실패하면 'CI 실패 고치기' 할 일을 만들고 알린다.
 * 스스로 고치기 시작하지 않는다(팀에 넘길지는 사용자가 정한다). 실패해도 작업에는 영향이 없다.
 */
function watchPushedCi(pushed: PushedCommit): Promise<void> {
  return followCi(pushed, {
    client: actionsClient(),
    addTodo: async (title, note) => void (await todoService.apply({ kind: 'add', title, note, top: true })),
    notify: (title, body) => {
      if (Notification.isSupported()) showNotice({ title, body }, null);
    },
  }).then(
    () => undefined,
    () => undefined,
  );
}

/** 창 위치·크기는 모니터 구성별로 기억한다(모니터를 뺐다 꽂아도 제자리로). 확인용 실행에서는 쓰지 않는다. */
const windowFile = join(homedir(), '.rauha', 'desktop', 'windows.json');
const remembers = (): boolean => process.env['RAUHA_SMOKE_SHOT'] === undefined && process.env['RAUHA_MEASURE_TYPING'] === undefined;
const workAreas = (): Rect[] => {
  const primary = screen.getPrimaryDisplay();
  return [primary, ...screen.getAllDisplays().filter((d) => d.id !== primary.id)].map((d) => d.workArea);
};
const screenKey = (): string => displayKey(screen.getAllDisplays().map((d) => d.bounds));
const readWindows = () => {
  try {
    return parseWindowFile(JSON.parse(readFileSync(windowFile, 'utf8')));
  } catch {
    return {};
  }
};

// ── 메뉴 막대(맥 오른쪽 위)·알림 영역(Windows) 아이콘: 도는 작업 수·허락 기다림·최근 작업, 눌러서 창 열기 ──
let tray: Tray | null = null;
let trayKey = '';

/** 맥은 검정+투명 템플릿(메뉴 막대 밝기에 맞춰 색이 바뀐다), Windows 는 앱 아이콘 */
function trayIcon(): Electron.NativeImage {
  const dir = join(app.getAppPath(), 'build');
  if (process.platform !== 'darwin') return nativeImage.createFromPath(join(dir, 'icon.png')).resize({ width: 16, height: 16 });
  const img = nativeImage.createFromPath(join(dir, 'trayTemplate.png'));
  img.setTemplateImage(true);
  return img;
}

/** 창을 앞으로(닫혀 있으면 새로 열고), 작업이면 그 작업의 팀 상세로, 탭이면 그 탭으로 */
function showFromTray(target: { job: string } | { tab: string } | null): void {
  const fresh = window === null && runnerRef !== null;
  if (fresh) open(runnerRef!);
  const w = window;
  if (w === null) return;
  if (w.isMinimized()) w.restore();
  w.show();
  w.focus();
  if (target === null) return;
  const send = () => ('job' in target ? w.webContents.send(IPC.openJob, target.job) : w.webContents.send(IPC.openTab, target.tab));
  if (fresh || w.webContents.isLoading()) w.webContents.once('did-finish-load', send);
  else send();
}

/** 카톡 같은 "안 본 것" 빨간 배지: 창을 안 볼 때 끝난 작업 + 기다리는 허락 */
let badge = UnreadBadge.empty();
let badgeShown = -1;

/** 맥은 Dock 의 빨간 숫자 배지, Windows 는 작업 표시줄 아이콘에 빨간 점 */
function applyBadge(count: number): void {
  if (count === badgeShown) return;
  badgeShown = count;
  if (process.platform === 'darwin') app.dock?.setBadge(UnreadBadge.label(count));
  else if (window !== null && process.platform === 'win32') {
    const dot = nativeImage.createFromBitmap(Buffer.from(redDotBitmap(16)), { width: 16, height: 16 });
    window.setOverlayIcon(count > 0 ? dot : null, count > 0 ? `안 본 것 ${count}개` : '');
  }
}

/**
 * 맥 메뉴 막대 아이콘에 카톡처럼 빨간 N 을 얹은 것. 템플릿 그림은 흑백으로만 그려지므로 템플릿을 끄고,
 * 돌고래는 메뉴 막대가 어두우면 흰색·밝으면 검정으로 직접 칠한다. 레티나(@2x) 그림에 그린다.
 */
function macTrayIconWithBadge(): Electron.NativeImage {
  try {
    const src = nativeImage.createFromPath(join(app.getAppPath(), 'build', 'trayTemplate@2x.png'));
    const raw = src.toBitmap();
    const size = bitmapPixels(raw.length, src.getSize());
    if (size === null) return trayIcon();
    const gray = nativeTheme.shouldUseDarkColors ? 0xff : 0x00;
    const bitmap = withNewBadge(recolored(raw, gray), size.width, size.height);
    return nativeImage.createFromBitmap(Buffer.from(bitmap), { width: size.width, height: size.height, scaleFactor: size.scaleFactor });
  } catch (e) {
    console.error('tray badge', e);
    return trayIcon();
  }
}

/** Windows 알림 영역 아이콘에 빨간 점을 얹은 것 */
function trayIconWithDot(): Electron.NativeImage {
  try {
    const base = trayIcon();
    const raw = base.toBitmap();
    const size = bitmapPixels(raw.length, base.getSize());
    if (size === null) return base;
    return nativeImage.createFromBitmap(Buffer.from(withRedDot(raw, size.width, size.height)), size);
  } catch (e) {
    console.error('tray dot', e);
    return trayIcon();
  }
}

/**
 * 트레이·배지 다시 그리기. 허락 답하기·작업판 소식 같은 IPC 처리 안에서 불리므로, 여기서 난 예외가 앱 오류 창
 * ("Uncaught Exception")이 되지 않게 기록만 하고 넘어간다(2026-11-24 맥 "invalid buffer size" 가 그렇게 떴다).
 */
function refreshTray(jobs: readonly { id: string; request: string; status: 'queued' | 'running' | 'waiting' | 'done' | 'stopped' }[] | null = null): void {
  try {
    drawTray(jobs);
  } catch (error) {
    appLog.record('main', `트레이를 다시 그리지 못했어요: ${errorText(error)}`);
  }
}

function drawTray(jobs: readonly { id: string; request: string; status: 'queued' | 'running' | 'waiting' | 'done' | 'stopped' }[] | null): void {
  const list = jobs ?? runnerRef?.board.jobs ?? [];
  badge = badge.observe(list.map((j) => ({ id: j.id, status: j.status })), window !== null && window.isFocused());
  const unread = badge.count(approvals.pending().length);
  applyBadge(unread);
  if (tray === null) return;
  const view = trayView({ jobs: list.map((j) => ({ id: j.id, request: j.request, status: j.status })), pending: approvals.pending().length, usage: usage.current().plan, now: new Date() });
  const marked = UnreadBadge.trayMarked(unread, list);
  const key = JSON.stringify({ view, unread, marked, dark: nativeTheme.shouldUseDarkColors, delfi: [deskDelfi?.visible, deskDelfi?.micOn], dayMemory: settings.dayMemory.enabled, meeting: meetingMenu(meeting?.view ?? null) });
  if (key === trayKey) return;
  trayKey = key;
  // 회의 받아쓰는 동안은 빨간 점(받아쓰는 줄 모르는 때가 없게)
  const recordingMeeting = meeting?.view.state === 'recording';
  // 맥은 카톡처럼 아이콘 오른쪽 위에 빨간 N(안 본 것이 있거나 일하는 동안), 옆 글자는 붙이지 않는다. Windows 는 안 본 것이 있을 때 빨간 점.
  if (process.platform === 'darwin') {
    tray.setTitle('');
    tray.setImage(marked || recordingMeeting ? macTrayIconWithBadge() : trayIcon());
  } else tray.setImage(unread > 0 || recordingMeeting ? trayIconWithDot() : trayIcon());
  tray.setToolTip(settings.dayMemory.enabled ? `${view.tooltip} · 하루 기억 켜짐` : view.tooltip);
  const items = view.items.map((i): MenuItemConstructorOptions => {
    if (i.kind === 'label') return { label: i.text, enabled: false };
    if (i.kind === 'open') return { label: 'rauha 열기', click: () => showFromTray(null) };
    if (i.kind === 'new') return { label: '새 작업 맡기기…', click: () => showFromTray({ tab: NEW_TASK_TAB }) };
    if (i.kind === 'job') return { label: i.text, click: () => showFromTray({ job: i.id }) };
    if (i.kind === 'separator') return { type: 'separator' };
    return { role: 'quit', label: 'rauha 종료' };
  });
  const meetingItems = meetingMenuItems();
  if (meetingItems.length > 0) items.splice(Math.max(0, items.findIndex((i) => i.role === 'quit')), 0, ...meetingItems, { type: 'separator' });
  const desk = deskDelfi;
  if (desk !== null) {
    const at = Math.max(0, items.findIndex((i) => i.role === 'quit'));
    items.splice(
      at,
      0,
      { label: '델피 보이기', type: 'checkbox', checked: desk.visible, click: () => (desk.visible ? desk.hide() : desk.show()) },
      { label: '"델피~" 듣기 (마이크)', type: 'checkbox', checked: desk.micOn, click: () => desk.setMic(!desk.micOn) },
      { type: 'separator' },
    );
  }
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

/** 시험 실행(가짜 팀)에서는 아이콘을 만들지 않는다(RAUHA_TRAY=1 이면 만든다) */
function startTray(): void {
  if (tray !== null || (isAutomatedRun(process.env) && process.env['RAUHA_TRAY'] !== '1')) return;
  try {
    tray = new Tray(trayIcon());
  } catch {
    return; // 아이콘을 못 띄우는 환경(일부 리눅스)에서는 없이 간다
  }
  // Windows 는 왼쪽 클릭으로 창을 연다(메뉴는 오른쪽 클릭). 맥은 누르면 메뉴가 열린다.
  if (process.platform !== 'darwin') tray.on('click', () => showFromTray(null));
  // 다크·라이트가 바뀌면 빨간 N 아이콘의 돌고래 색을 다시 칠한다
  nativeTheme.on('updated', () => refreshTray());
  refreshTray();
}

function open(runner: JobRunner): void {
  // 확인용: RAUHA_DISPLAY=2 처럼 정하면 창을 그 모니터(1이 주 모니터)에 띄운다. 쓰는 모니터를 가리지 않고 눈으로 따라가 볼 때 쓴다.
  // 시험 실행(RAUHA_ 환경 변수가 있는 실행)은 정하지 않아도 2번 모니터에 띄우고, 2번이 없으면 창을 아예 보이지 않는다(1번 모니터를 가리지 않게).
  const auto = isAutomatedRun(process.env);
  const forced = placeOnDisplay(testDisplay(process.env), workAreas(), { width: 1280, height: 820 });
  const placed = forced ?? restoreBounds(remembers() ? (readWindows()[screenKey()] ?? null) : null, workAreas(), { width: 1280, height: 820 });
  window = new BrowserWindow({
    x: placed.x,
    y: placed.y,
    width: placed.width,
    height: placed.height,
    minWidth: 480,
    minHeight: 360,
    // 자동 확인 실행(스모크·측정)은 창을 화면에 띄우지 않는다: 사용자가 쓰는 모니터를 가리지 않게
    show: remembers() && (!auto || forced !== null),
    backgroundColor: BACKGROUND,
    title: 'Rauha',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    ...windowChrome(process.platform, release()),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 자동 확인 실행은 창이 숨겨져 있어도 화면이 계속 그려지게 한다
      backgroundThrottling: remembers(),
    },
  });
  if (placed.maximized) window.maximize();
  // 화면은 앱 안 파일 하나뿐이다. 새 창은 만들지 않고, 다른 곳으로 옮겨 가는 것도 막는다(https 주소는 기본 브라우저로).
  window.webContents.setWindowOpenHandler(({ url }) => {
    void openSafe(url).catch(() => undefined);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppPage(url, window?.webContents.getURL() ?? '')) {
      event.preventDefault();
      void openSafe(url).catch(() => undefined);
    }
  });
  // 권한은 모두 거절한다. 단 바탕화면 델피 창의 마이크(소리만)는 사용자가 "델피~ 듣기"를 켰을 때만 허락한다.
  window.webContents.session.setPermissionRequestHandler((wc, permission, done, details) =>
    done(deskDelfi?.allowsMedia(wc, permission, 'mediaTypes' in details ? details.mediaTypes : undefined) === true),
  );
  window.webContents.session.setPermissionCheckHandler((wc, permission, _origin, details) =>
    wc !== null && deskDelfi?.allowsMedia(wc, permission, details.mediaType === undefined ? undefined : [details.mediaType]) === true,
  );
  if (remembers() && !auto) {
    let timer: NodeJS.Timeout | undefined;
    const save = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (window === null || window.isMinimized() || window.isFullScreen()) return;
        try {
          const all = { ...readWindows(), [screenKey()]: { ...window.getNormalBounds(), maximized: window.isMaximized() } };
          mkdirSync(dirname(windowFile), { recursive: true });
          writeFileSync(windowFile, JSON.stringify(all, null, 2));
        } catch {
          /* 기억 못 해도 창은 그대로 쓴다 */
        }
      }, 500);
    };
    window.on('resize', save);
    window.on('move', save);
  }
  // 창을 보면 끝난 작업은 본 것: 빨간 배지를 지운다(허락 기다림은 남는다)
  window.on('focus', () => {
    badge = badge.seen();
    refreshTray();
  });
  window.on('closed', () => {
    window = null;
    // 바탕화면 델피 창이 남아 있어도 메인 창을 닫으면 지금처럼 앱을 끈다(맥은 Dock 에 남는다)
    if (quitWhenAllClosed(process.platform)) app.quit();
  });
  window.webContents.on('console-message', (details) => {
    if (details.level === 'error') appLog.record('renderer', `${details.message} (${basename(details.sourceId)}:${details.lineNumber})`);
  });
  window.webContents.on('render-process-gone', (_event, details) => appLog.record('renderer', `화면 프로세스가 끝났어요: ${details.reason} (코드 ${details.exitCode})`));
  window.webContents.on('did-fail-load', (_event, code, description, url) => appLog.record('renderer', `화면을 못 불러왔어요: ${description} (${code}) ${basename(url)}`));
  // 전체 화면에서는 맥 신호등이 사라지므로 화면의 제목줄도 접는다
  window.on('enter-full-screen', () => window?.webContents.send(IPC.fullScreen, true));
  window.on('leave-full-screen', () => window?.webContents.send(IPC.fullScreen, false));
  const fakePlatform = process.env['RAUHA_SMOKE_SHOT'] !== undefined ? process.env['RAUHA_SMOKE_PLATFORM'] : undefined;
  void window.loadFile(join(__dirname, 'renderer', 'index.html'), fakePlatform === undefined ? undefined : { query: { platform: fakePlatform } });
  const shot = process.env['RAUHA_SMOKE_SHOT'];
  if (shot !== undefined) window.webContents.once('did-finish-load', () => void smoke(runner, shot));
  const typing = process.env['RAUHA_MEASURE_TYPING'];
  if (typing !== undefined)
    window.webContents.once('did-finish-load', () =>
      void measureTyping(window!, typing, () => ['결제 타임아웃 원인 찾아줘', '온보딩 시안 3개', '주간보고 초안', 'VPC 피어링 정리 문서', '정산 배치 알림'].forEach((t) => runner.submit(t))).then(() => app.quit()),
    );
}

let authCheck: (() => Promise<AccountCheck>) | null = null;
let updateView: (() => UpdateView) | null = null;

/** 진단 정보 복사: 상태를 모아 가린 마크다운을 클립보드에 넣는다. 확인용 실행(창 숨김)에서는 사용자의 클립보드를 건드리지 않는다. */
async function copyDiagnostics(): Promise<DiagnosticsResult> {
  try {
    const work = process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? null;
    const executable = (path: string): boolean => {
      try {
        accessSync(path, fsConstants.X_OK);
        return true;
      } catch {
        return false;
      }
    };
    const win = window;
    const bounds = win?.getBounds();
    const chrome = windowChrome(process.platform, release());
    const snapshot = await collectSnapshot({
      now: () => new Date(),
      app: { version: app.getVersion(), packaged: app.isPackaged },
      os: { platform: process.platform, version: process.getSystemVersion(), arch: process.arch, chip: cpus()[0]?.model.trim() ?? null },
      runtime: { electron: process.versions.electron ?? '', node: process.versions.node, chrome: process.versions.chrome ?? '' },
      workFolder: work,
      fs: { exists: existsSync, executable },
      repoCount: async () => (work === null ? null : (await scanWorkFolder(work)).filter((e) => e.kind === 'repo').length),
      claudePath: claudeExecutable(),
      auth: () => (authCheck === null ? Promise.reject(new Error('로그인 확인이 아직 준비되지 않았어요')) : authCheck()),
      pathEnv: process.env['PATH'] ?? '',
      env: process.env,
      tools: ['git', 'aws', 'gh', 'node'],
      usage: () => {
        const health = usage.health();
        return { readAt: health.readAt, failure: health.failure };
      },
      update: () => updateView?.() ?? null,
      logs: () => appLog.lines(),
      window: () => (bounds === undefined ? null : { width: bounds.width, height: bounds.height, displays: screen.getAllDisplays().length }),
      mac: () => (process.platform === 'darwin' && win != null ? { titleBarStyle: chrome.titleBarStyle ?? 'default', trafficLight: chrome.trafficLightPosition ?? null, fullScreen: win.isFullScreen() } : null),
    });
    const markdown = DiagnosticReport.of(snapshot, Redactor.of(home, userName())).toMarkdown();
    const copied = remembers();
    if (copied) clipboard.writeText(markdown);
    return { ok: true, copied, lines: markdown.split('\n').length, markdown };
  } catch (error) {
    appLog.record('main', `진단 정보를 만들지 못했어요: ${errorText(error)}`);
    return { ok: false, error: '진단 정보를 만들지 못했어요.' };
  }
}

/** 확인용: 일 5개(하나는 허락 요청)를 연달아 넣고 화면을 찍은 뒤 끝낸다(RAUHA_SMOKE_SHOT=찍을 png 경로). */
async function smoke(runner: JobRunner, path: string): Promise<void> {
  const { writeFileSync } = await import('node:fs');
  const only = process.env['RAUHA_SMOKE_REQUEST'];
  for (const text of only !== undefined ? only.split('‖').map((t) => t.trim()).filter((t) => t !== '') : ['결제 타임아웃 원인 찾아줘', '온보딩 시안 3개', '주간보고 허락 초안', 'VPC 피어링 정리 문서', '정산 배치 알림']) runner.submit(text);
  // 확인용: RAUHA_SMOKE_EVERY=ms 면 일이 도는 동안 그 간격으로 화면(path-1.png …)과 진행 줄을 남기고, 일이 다 끝나면 기다림을 끝낸다
  const every = Number(process.env['RAUHA_SMOKE_EVERY'] ?? '0');
  const until = Date.now() + Number(process.env['RAUHA_SMOKE_WAIT'] ?? '4300');
  const thenQueue = (process.env['RAUHA_SMOKE_THEN'] ?? '').split('‖').map((t) => t.trim()).filter((t) => t !== '');
  if (every > 0) {
    for (let n = 1; Date.now() < until; n += 1) {
      await new Promise((r) => setTimeout(r, every));
      // RAUHA_SMOKE_OPEN=선택자: 그 차례에 한 번 누른다(예: 진행 보기를 열어 무대를 찍는다)
      const open = process.env['RAUHA_SMOKE_OPEN'];
      if (open !== undefined && n === Number(process.env['RAUHA_SMOKE_OPEN_AT'] ?? '2')) await window!.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(open)})?.click()`);
      // RAUHA_SMOKE_STOP_AT=n: 그 차례에 도는 일을 모두 멈춘다(멈춤이 팀원까지 멈추는지 확인)
      if (n === Number(process.env['RAUHA_SMOKE_STOP_AT'] ?? '-1')) for (const j of runner.board.jobs) if (j.status === 'running' || j.status === 'waiting') runner.stop(j.id);
      const shot = await window!.webContents.capturePage();
      writeFileSync(path.replace(/\.png$/, `-${n}.png`), shot.toPNG());
      // RAUHA_SMOKE_ALLOW=1: 허락 카드가 보이면(화면을 찍은 뒤) "Allow once" 를 누른다(허락 → 트레이 다시 그리기 경로 확인)
      if (process.env['RAUHA_SMOKE_ALLOW'] === '1') {
        const clicked = await window!.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Allow once' && !x.disabled); if (!b) return null; const who = [...document.querySelectorAll('.who')].map((w) => w.textContent).filter((t) => t.startsWith('Requested by')).pop() ?? ''; b.click(); return who; })()`);
        if (clicked !== null) console.log('ALLOWED', n, JSON.stringify(clicked));
      }
      const jobs = boardView(runner.board, threads).jobs;
      console.log('TICK', n, JSON.stringify(jobs.map((j) => ({ status: j.status, role: j.role, cast: j.cast, notes: j.notes.map((x) => `${x.role ?? '-'}: ${x.message}`) }))));
      // RAUHA_SMOKE_THEN=다음 말들(‖ 로 나눔): 앞 일이 다 끝나면 메인 채팅에 차례로 보낸다(이어서 말하기 확인)
      if (jobs.every((j) => j.status === 'done' || j.status === 'stopped')) {
        const next = thenQueue.shift();
        if (next === undefined) break;
        // ↩ 로 시작하면 마지막 일에 Reply(이어 묻기)로 보낸다
        const last = jobs[jobs.length - 1];
        if (next.startsWith('↩') && last !== undefined) await window!.webContents.executeJavaScript(`window.rauha.followUp(${JSON.stringify(last.id)}, ${JSON.stringify(next.slice(1).trim())}, false)`);
        else runner.submit(next);
      }
    }
  } else await new Promise((r) => setTimeout(r, Math.max(0, until - Date.now())));
  const width = Number(process.env['RAUHA_SMOKE_WIDTH'] ?? '0');
  if (width > 0) {
    window?.setSize(width, Number(process.env['RAUHA_SMOKE_HEIGHT'] ?? '640'));
    await new Promise((r) => setTimeout(r, 500));
  }
  const click = process.env['RAUHA_SMOKE_CLICK'];
  if (click !== undefined) {
    // 여러 번 누르려면 ;; 로 이어 쓴다(예: 첫 실행 확인 창을 닫고 탭을 연다)
    for (const selector of click.split(';;')) {
      await window!.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(selector)})?.click()`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  // 확인용: 입력창에 글을 쳐 넣는다(예: /re 를 쳐서 명령 자동완성을 본다)
  const type = process.env['RAUHA_SMOKE_TYPE'];
  if (type !== undefined) {
    await window!.webContents.executeJavaScript(`(() => { const i = document.querySelector('.composer textarea'); i.value = ${JSON.stringify(type)}; i.dispatchEvent(new Event('input')); i.focus(); })()`);
    await new Promise((r) => setTimeout(r, 300));
  }
  // 확인용: 화면에서 식을 돌려 결과를 글로 찍는다(클릭 뒤 화면은 숨김 창에서 그려지지 않으니 글자로 확인한다). 예: 버튼 누른 뒤 안내 글
  const evaluate = process.env['RAUHA_SMOKE_EVAL'];
  if (evaluate !== undefined) {
    const waitMs = Number(process.env['RAUHA_SMOKE_EVAL_WAIT'] ?? '1500');
    await new Promise((r) => setTimeout(r, waitMs));
    console.log('EVAL', JSON.stringify(await window!.webContents.executeJavaScript(evaluate)));
  }
  const image = await window!.webContents.capturePage();
  writeFileSync(path, image.toPNG());
  console.log(JSON.stringify(boardView(runner.board, threads).jobs.map((j) => [j.status, j.role, j.lastLine, j.stopReason, j.result?.slice(0, 200)])));
  app.quit();
}

let runnerRef: JobRunner | null = null;

const UPDATE_FIRST_MS = 5_000;
const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000;

/** 새 버전 알림: 시작 5초 뒤 한 번, 이후 6시간마다 확인한다. 자동 설치는 없다(내려받기는 브라우저로). */
function startUpdates(): void {
  if (process.env['RAUHA_SMOKE_COMPOSE'] === '1' || process.env['RAUHA_MEASURE_TYPING'] !== undefined) return;
  const current = AppVersion.parse(app.getVersion());
  if (current === null) return;
  const fakeUpdate = process.env['RAUHA_FAKE_UPDATE'] === '1';
  const fake: FetchLike = async () => ({ ok: true, json: async () => fakeReleases() });
  const attempts = new FileAttemptStore(join(app.getPath('userData'), 'update-attempt.json'), join(app.getPath('userData'), 'update-swap.result'));
  const service = new UpdateService({
    fetch: fakeUpdate ? fake : (url, init) => fetch(url, init),
    // 확인용 가짜 응답은 진짜 기록 파일을 건드리지 않는다
    store: fakeUpdate ? { load: async () => null, save: async () => undefined } : new FileUpdateStore(join(app.getPath('userData'), 'update.json')),
    current,
    platform: process.platform,
    arch: process.arch,
    now: () => new Date(),
    enabled: () => settings.autoUpdateCheck,
    openExternal: (url) => openSafe(url),
    onChange: (view) => window?.webContents.send(IPC.updateState, view),
    attempts,
    // 앱 안 설치는 설치본에서만(개발 실행은 앱 파일이 electron이라 덮어쓰면 안 된다). 확인용 가짜 응답일 때도 막는다.
    ...(app.isPackaged && !fakeUpdate && (process.platform === 'win32' || process.platform === 'darwin')
      ? {
          installer: createInstaller({
            platform: process.platform,
            execPath: process.execPath,
            pid: process.pid,
            tempDir: app.getPath('temp'),
            home: homedir(),
            canWrite: canWriteDir,
            logPath: join(app.getPath('userData'), 'logs', 'update-swap.log'),
            resultPath: join(app.getPath('userData'), 'update-swap.result'),
            attempts,
            now: () => new Date(),
            fetch: (url, signal) => fetch(url, { signal }),
            // 앱이 안 닫히면 설치 스크립트가 60초 기다리다 실패하니, 10초 안에 안 닫히면 강제로 끝낸다
            quit: () => {
              app.quit();
              setTimeout(() => app.exit(0), 10_000);
            },
          }),
        }
      : fakeUpdate && process.env['RAUHA_FAKE_INSTALL'] === '1'
        ? { installer: fakeInstaller(process.env['RAUHA_FAKE_INSTALL_FAIL'] === '1', Number(process.env['RAUHA_FAKE_INSTALL_STEP_MS'] ?? '400')) }
        : {}),
  });
  updateView = () => service.view();
  ipcMain.handle(IPC.updateState, () => service.view());
  ipcMain.handle(IPC.updateCheck, () => service.check());
  ipcMain.handle(IPC.updateDownload, () => service.download());
  ipcMain.handle(IPC.updateDismiss, () => service.dismiss());
  ipcMain.handle(IPC.updateInstall, () => service.installNow());
  ipcMain.handle(IPC.updateCancel, () => service.cancel());
  void service.init().then(() => {
    setTimeout(() => void service.autoCheck(), UPDATE_FIRST_MS);
    setInterval(() => void service.autoCheck(), UPDATE_EVERY_MS);
  });
}

/** 앱 안 Claude 로그인: 앱에 들어 있는 실행 파일을 지금 계정의 설정 폴더로 돌린다. 확인용 가짜 팀 실행에서만 실행 파일을 바꿀 수 있다. */
function startAuth(): void {
  const login = new ClaudeLogin({
    executable: () => (FAKE ? process.env['RAUHA_CLAUDE_EXECUTABLE'] : undefined) ?? claudeExecutable(),
    env: async () => {
      const profile = (await profileResolver(home, settings.account))(currentWorkDir());
      const agentEnv = profile.agentEnv(home);
      const dir = agentEnv['CLAUDE_CONFIG_DIR'];
      if (dir !== undefined) mkdirSync(dir, { recursive: true });
      return { ...process.env, ...agentEnv };
    },
    onChange: (view) => window?.webContents.send(IPC.authState, view),
  });
  authCheck = () => login.check();
  ipcMain.handle(IPC.authStatus, () => login.check());
  ipcMain.handle(IPC.authLogin, () => {
    void login.start();
    return login.view();
  });
  ipcMain.on(IPC.authCancel, () => login.cancel());
}

function installMenu(): void {
  const template = appMenuTemplate(process.platform, 'Rauha', () => window?.webContents.send(IPC.openTab, 'settings'));
  Menu.setApplicationMenu(template === null ? null : Menu.buildFromTemplate(template));
}

/** 시작 중 하나라도 던지면 창이 안 뜬 채 조용히 꺼진 것처럼 보인다. 로그에 남기고 오류 창으로 알린 뒤 끝낸다. */
function reportStartupFailure(error: unknown): void {
  appLog.record('main', `시작하다 멈춤: ${errorText(error)}`);
  const failure = startupFailure(error, join(app.getPath('userData'), 'logs', 'app.log'));
  dialog.showErrorBox(failure.title, failure.body);
  app.exit(1);
}

void app.whenReady().then(async () => {
  // 꺼지다 남은 이미지 임시 폴더를 치운다
  void attachments.sweep();
  // Finder·Dock으로 연 앱은 셸 PATH를 못 받는다. 로그인 셸에서 읽어 합친다(Windows는 그대로).
  await adoptShellPath();
  installMenu();
  if (process.env['RAUHA_SMOKE_COMPOSE'] === '1') return smokeCompose();
  // 앱이 꺼지면서 정리하지 못한 worktree를 치운다(바뀐 내용은 작업 브랜치로 남긴다)
  await cleanupLeftovers(worktreeRoot()).catch(() => 0);
  settings = await settingsStore.load();
  ruleBook = await ruleStore.load().catch(() => RuleBook.empty());
  defaultRules = await defaultRulesStore.load();
  team = await teamStore.load();
  await todoService.releaseOrphans(new Set());
  const runner = await startRunner();
  ipcMain.handle(IPC.settingsGet, () => (process.env['RAUHA_WORK_DIR'] !== undefined ? { ...settings, workFolder: currentWorkDir(), folderApproved: true, firstRunDone: true } : settings));
  ipcMain.handle(IPC.settingsUpdate, async (_e, patch: unknown) => {
    const before = { account: settings.account, folder: settings.workFolder, dayMemory: settings.dayMemory.enabled };
    settings = updateSettings(settings, (typeof patch === 'object' && patch !== null ? patch : {}) as SettingsPatch);
    await settingsStore.save(settings);
    screenAsk?.apply(settings.screenAsk);
    deskDelfi?.refreshLook();
    refreshQuick();
    // 하루 기억을 새로 켤 때 한 번 알린다(취소하면 다시 끈다)
    if (settings.dayMemory.enabled && !before.dayMemory) {
      const ok = isAutomatedRun(process.env) || (await confirmDayMemory());
      if (!ok) {
        settings = updateSettings(settings, { dayMemory: { ...settings.dayMemory, enabled: false } });
        await settingsStore.save(settings);
      }
    }
    void activityRecorder?.tick();
    refreshTray();
    // work·personal 계정이나 작업 폴더가 바뀌면 그 계정의 한도를 바로 다시 읽는다(25초 주기를 기다리지 않는다)
    if (settings.account !== before.account || settings.workFolder !== before.folder) void usage.refresh('account-change');
    return settings;
  });
  ipcMain.handle(IPC.usageGet, () => {
    const p = usage.current().plan;
    return p === null ? null : { session: p.session, weekly: p.weekly };
  });
  ipcMain.handle(IPC.conversationReset, async (_e, input: unknown): Promise<ConversationResetResult> => {
    try {
      const roots = ConversationResetDto.from(input).targets(folders().map((f) => f.root));
      const profileFor = await profileResolver(home, settings.account);
      for (const root of roots) await RepoConversations.under(profileFor(root).sessionsDir(home)).clear(root);
      await chatHistory.clear(runner.board.jobs.map((j) => j.id));
      return { ok: true, cleared: roots.length };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '대화를 비우지 못했어요.' };
    }
  });
  ipcMain.handle(IPC.chatHistoryNow, async () => {
    await chatHistoryReady;
    return chatHistory.restored();
  });
  ipcMain.handle(IPC.chatHistoryClear, () => chatHistory.clear(runner.board.jobs.map((j) => j.id)));
  registerUsageIpc(ipcMain, usage);
  ipcMain.handle(IPC.accountsList, async () => {
    // 설정 파일이 깨졌어도 설정 화면은 열려야 한다(계정 목록만 비운다).
    const names = await accountNames(home).catch(() => []);
    return { names, selected: settings.account };
  });
  ipcMain.handle(IPC.folderPick, async () => {
    const result = await dialog.showOpenDialog(window ?? undefined!, { properties: ['openDirectory', 'createDirectory'], title: '작업 폴더 고르기' });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  // 최근 폴더: 설정에 저장된 경로만 확인하고(화면이 준 경로는 보지 않는다), 목록에서 빼는 일만 한다
  ipcMain.handle(IPC.recentFoldersCheck, () => Object.fromEntries(settings.recentFolders.map((p) => { const f = folderFacts(p); return [p, f.exists && f.isDirectory]; })));
  ipcMain.handle(IPC.dayMemoryToday, () => dayMemoryToday());
  ipcMain.handle(IPC.dayMemoryClear, () => {
    activityRecorder?.stop();
    activityFiles.clear();
  });
  ipcMain.handle(IPC.dayMemoryOpen, async () => {
    mkdirSync(join(dataDir, 'activity'), { recursive: true });
    await shell.openPath(join(dataDir, 'activity'));
  });
  startDayMemory();
  ipcMain.handle(IPC.recentFoldersForget, async (_e, path: unknown) => {
    if (typeof path !== 'string') return settings;
    settings = forgetRecentFolder(settings, path);
    await settingsStore.save(settings);
    return settings;
  });
  ipcMain.handle(IPC.reposList, async (): Promise<RepoRow[]> => {
    const entries = await scanWorkFolder(currentWorkDir());
    const working = (root: string) => runner.board.jobs.filter((j) => !j.isOver && (jobRoots.get(j.id) === root || ledger.repoOf(j.id) === root)).length;
    return entries.map((e) => ({ name: e.name, root: e.root, relative: e.relative, kind: e.kind, status: e.status, working: working(e.root), worktrees: ledger.worktreeJobs(e.root) }));
  });
  // git 탭: 앱이 작업 폴더에서 찾은 레포의 루트에서만 git을 돌린다
  const gitGate = new RepoGate(async () => (await scanWorkFolder(currentWorkDir())).filter((e) => e.kind === 'repo').map((e) => e.root));
  // GitHub Actions 보기(읽기 전용). 토큰은 GitHub CLI 로그인이 있을 때만 main 안에서 쓴다.
  // 커밋 메시지 초안: 스테이지한 diff 만 Sonnet 에 한 번(확인용 실행에서는 모델을 부르지 않는다)
  const draftCommitMessage = async (diff: string, style: string): Promise<{ subject: string; body: string }> => {
    if (process.env['RAUHA_FAKE_TEAM'] !== undefined) return { subject: 'feat: add n (draft)', body: 'Drafted from the staged diff.' };
    const profile = (await profileResolver(home, settings.account))(currentWorkDir());
    try {
      return await draftCommit(diff, style, { ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, claudeExecutable(), undefined, settings.models.sonnet);
    } catch (e) {
      throw new GitFailure('FAILED', e instanceof DomainError ? e.message : 'Could not write a commit message. Check sign-in or the usage limit.');
    }
  };
  const githubActions = GithubActionsClient.create({ fetch: (u, i) => fetch(u, i), ghToken: ghCliToken, userAgent: `rauha/${app.getVersion()}` });
  ipcMain.handle(IPC.gitCall, (_e, fn: unknown, root: unknown, arg: unknown) =>
    dispatchGit({ gate: gitGate, protectedBranches: () => settings.protectedBranches, openExternal: (url) => openSafe(url), actions: githubActions, draftCommit: draftCommitMessage }, fn, root, arg),
  );
  ipcMain.handle(CHECKPOINT_IPC.call, async (_e, fn: unknown, arg: unknown) => {
    await checkpointsReady;
    return dispatchCheckpoint(checkpoints, fn, arg);
  });
  ipcMain.handle(IPC.commandsGet, () => commandStore.load());
  // Claude Code 에 등록한 명령: 작업 폴더 .claude/commands → ~/.claude/commands(링크도 따라간다) 순으로 찾는다
  ipcMain.handle(CLAUDE_COMMAND_IPC, (_e, name: unknown, args: unknown) => (typeof name !== 'string' || typeof args !== 'string' ? null : expandFromDisk(name, args)));
  ipcMain.handle(NOTEBOOK_IPC.get, () => notebookService.get());
  ipcMain.handle(NOTEBOOK_IPC.forget, async (_e, id: unknown) => {
    if (typeof id === 'string') await notebookService.forget(id).catch(() => undefined);
    return notebookService.get();
  });
  ipcMain.handle(DATA_IPC.todoGet, () => todoService.get());
  ipcMain.handle(DATA_IPC.memoGet, () => memoService.get());
  ipcMain.handle(DATA_IPC.memoApply, (_e, op: unknown) => memoService.apply(op));
  ipcMain.handle(DATA_IPC.todoApply, (_e, op: unknown) => todoService.apply(op));
  ipcMain.handle(DATA_IPC.recordsGet, () => recordService.get());
  ipcMain.handle(DATA_IPC.recordsApply, (_e, op: unknown) => recordService.apply(op));
  registerBlogIpc(ipcMain, {
    folderNames: () => folders().map((f) => f.name),
    companyNames: () => settings.blogNames,
    draft: async (note, tone) => {
      // 확인용 실행(RAUHA_FAKE_TEAM)에서는 모델을 부르지 않는다
      if (process.env['RAUHA_FAKE_TEAM'] !== undefined) return FAKE_BLOG_DRAFT(tone);
      const profile = (await profileResolver(home, settings.account))(currentWorkDir());
      return draftBlog(note, tone, { ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, claudeExecutable(), undefined, undefined, settings.models.sonnet);
    },
    pickPath: async (fileName) => {
      const result = await dialog.showSaveDialog(window ?? undefined!, { title: '블로그 글 저장', defaultPath: join(app.getPath('documents'), fileName), filters: [{ name: 'Markdown', extensions: ['md'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
      return result.canceled || !result.filePath ? null : result.filePath;
    },
  });
  codeFiles = registerWorkbench(ipcMain, { workFolder: () => process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? null, send: (channel, event) => window?.webContents.send(channel, event), onQuit: (cleanup) => app.on('before-quit', cleanup), trash: (abs) => shell.trashItem(abs), reveal: (abs) => shell.showItemInFolder(abs) });
  dockerRef = registerDockerIpc(ipcMain, { workDir: () => process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? null, send: (channel, event) => window?.webContents.send(channel, event), onQuit: (cleanup) => app.on('before-quit', cleanup) });
  // AWS 탭: .ovpn 으로 VPN(OpenVPN), AWS 프로필. DB 탭이 "서버에 못 닿음" 안내에 VPN 상태를 쓰므로 먼저 만든다
  const awsParts = registerAwsIpc(ipcMain, {
    dataDir,
    home,
    platform: process.platform,
    env: projectEnv(),
    safeStorage,
    send: (channel, payload) => window?.webContents.send(channel, payload),
    beforeQuit: (handler) => app.on('before-quit', handler),
    quit: () => app.quit(),
    pickOvpn: async () => {
      const result = await dialog.showOpenDialog(window ?? undefined!, { title: 'Add a VPN profile (.ovpn)', defaultPath: app.getPath('downloads'), properties: ['openFile'], filters: [{ name: 'OpenVPN profile', extensions: ['ovpn', 'conf'] }, { name: 'All files', extensions: ['*'] }] });
      return result.canceled || result.filePaths[0] === undefined ? null : result.filePaths[0];
    },
  });
  // AWS 작업 팀원에게 붙일 지금 상태(프로필·리전·VPN). 설정 파일만 읽는다
  awsNowText = () => awsParts.aws.nowLine(awsParts.vpn.active());
  dbService = registerDbIpc(ipcMain, {
    dataDir,
    safeStorage,
    vpnState: () => ({ connected: awsParts.vpn.activeName(), profiles: awsParts.vpn.profileCount() }),
    onQuit: (cleanup) => app.on('before-quit', cleanup),
    pickFile: async () => {
      const startIn = process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? app.getPath('documents');
      const result = await dialog.showOpenDialog(window ?? undefined!, { title: 'Open a SQLite file', defaultPath: startIn, properties: ['openFile'], filters: [{ name: 'SQLite database', extensions: ['db', 'sqlite', 'sqlite3', 'db3', 's3db', 'sl3'] }, { name: 'All files', extensions: ['*'] }] });
      return result.canceled || result.filePaths[0] === undefined ? null : result.filePaths[0];
    },
    saveCsv: async (fileName, text) => {
      const startIn = process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? app.getPath('documents');
      const result = await dialog.showSaveDialog(window ?? undefined!, { title: 'Save CSV', defaultPath: join(startIn, fileName), filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
      if (result.canceled || !result.filePath) return null;
      writeFileSync(result.filePath, text, 'utf8');
      return result.filePath;
    },
  });
  // 커넥터·플러그인은 지금 계정의 Claude Code 설정 폴더(CLAUDE_CONFIG_DIR)에서 Claude Code 가 직접 다룬다(토큰은 rauha 가 읽지 않는다)
  const accountEnv = async (): Promise<Record<string, string>> => {
    const profile = (await profileResolver(home, settings.account))(currentWorkDir());
    const agentEnv = profile.agentEnv(home);
    if (agentEnv['CLAUDE_CONFIG_DIR'] !== undefined) mkdirSync(agentEnv['CLAUDE_CONFIG_DIR'], { recursive: true });
    return { ...(process.env as Record<string, string>), ...agentEnv };
  };
  // Claude 대화 내역: 기본 ~/.claude 와 지금 rauha 계정의 설정 폴더(다르면 둘 다). 대화 파일(projects/*/*.jsonl)만 읽는다
  const history = new ClaudeHistoryService({
    roots: async () => {
      const base = process.env['CLAUDE_CONFIG_DIR'] ?? join(homedir(), '.claude');
      const account = (await accountEnv())['CLAUDE_CONFIG_DIR'];
      const out = [{ dir: base, label: base === join(homedir(), '.claude') ? '~/.claude' : base }];
      if (account !== undefined && resolvePath(account).toLowerCase() !== resolvePath(base).toLowerCase()) out.push({ dir: account, label: `rauha account (${basename(account)})` });
      // rauha 의 모든 계정(personal·work …) 대화도: ~/.rauha/profiles/<이름>/claude
      const profiles = join(homedir(), '.rauha', 'profiles');
      let names: string[] = [];
      try {
        names = readdirSync(profiles);
      } catch {
        /* 계정 폴더가 아직 없다 */
      }
      for (const name of names) {
        const dir = join(profiles, name, 'claude');
        if (out.some((o) => resolvePath(o.dir).toLowerCase() === resolvePath(dir).toLowerCase())) continue;
        if (existsSync(join(dir, 'projects'))) out.push({ dir, label: `rauha account (${name})` });
      }
      return out;
    },
    // 다른 AI 대화(읽기만): Kiro CLI·crew, Codex
    others: { kiro: join(homedir(), '.kiro'), codex: join(homedir(), '.codex') },
  });
  ipcMain.handle(CLAUDE_HISTORY_IPC.list, () => history.list());
  ipcMain.handle(CLAUDE_HISTORY_IPC.open, (_e, id: unknown) => history.open(id));
  // 바깥 AI(Kiro · Codex): 각 회사 CLI 를 실행만 한다. 로그인·토큰은 CLI 몫(rauha 는 읽지 않는다)
  const externalAi = ExternalAiService.create({ platform: process.platform, env: projectEnv(), fake: process.env['RAUHA_FAKE_TEAM'] !== undefined });
  ipcMain.handle(EXTERNAL_AI_IPC.status, () => externalAi.status());
  ipcMain.handle(EXTERNAL_AI_IPC.ask, (_e, id: unknown, prompt: unknown) => externalAi.ask(id, prompt, currentWorkDir()));
  ipcMain.handle(EXTERNAL_AI_IPC.login, (_e, id: unknown, switchAccount: unknown) => externalAi.login(id, switchAccount === true));
  ipcMain.handle(EXTERNAL_AI_IPC.logout, (_e, id: unknown) => externalAi.logout(id));
  ipcMain.handle(EXTERNAL_AI_IPC.install, (_e, id: unknown) => externalAi.install(id));
  // 이력서용 내 작업: 작업 폴더 레포들의 커밋 읽기(읽기만) · 커밋 제목과 숫자만으로 이력서 초안
  // clone 없이 GitHub 에서 읽기(gh CLI 여러 계정). 결과는 저장해 두고 My work·채용 검토실에 합친다
  const githubWork = GithubWorkService.create({ platform: process.platform, env: projectEnv(), cacheFile: join(dataDir, 'github-work.json') });
  ipcMain.handle(MY_WORK_IPC.ghLogins, () => githubWork.logins());
  ipcMain.handle(MY_WORK_IPC.ghLogin, () => githubWork.login());
  ipcMain.handle(MY_WORK_IPC.ghScan, async (_e, force: unknown) => {
    const r = await githubWork.scan(GitAccounts.from(settings.gitAccounts).logins, force === true);
    workCache = null;
    return r.ok ? { ok: true, data: { at: r.data.at, repos: r.data.repos, commits: r.data.commits.length, notes: r.data.notes } } : r;
  });
  /** 저장해 둔 GitHub 결과(계정에 GitHub 로그인을 묶었을 때만) */
  const remoteWork = async (): Promise<RemoteWork | null> => (GitAccounts.from(settings.gitAccounts).logins.length === 0 ? null : githubWork.cached());
  /** 로컬 커밋 + GitHub 커밋(같은 커밋은 한 번) */
  const mergeCommits = (local: readonly WorkCommit[], remote: readonly WorkCommit[]): WorkCommit[] => {
    const seen = new Set(local.map((c) => c.hash));
    return [...local, ...remote.filter((c) => !seen.has(c.hash))];
  };
  ipcMain.handle(MY_WORK_IPC.scan, async (_e, since: unknown) => {
    try {
      const repos = (await scanWorkFolder(currentWorkDir())).filter((e) => e.kind === 'repo').map((e) => e.root);
      const from = typeof since === 'number' && Number.isFinite(since) && since > 0 ? since : 0;
      const local = await scanMyWork(repos, from);
      const remote = await remoteWork();
      const commits = mergeCommits(local, (remote?.commits ?? []).filter((c) => c.at >= from));
      return { ok: true, data: { commits, repos: repos.length + (remote?.repos ?? 0) } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  // 채용 검토실: My work 에 묶은 내 계정들의 커밋 요약(제목·숫자·언어·설정 파일 스택)으로 A~E 회사가 따로 평가·대화.
  // 다섯 회사가 같은 요약을 쓰므로 한 번 모아 두고(계정·작업 폴더가 같을 때) 다시 쓴다
  let workCache: { key: string; note: string; facts: WorkFacts } | null = null;
  const myWork = async (): Promise<{ note: string; facts: WorkFacts } | null> => {
    const accounts = GitAccounts.from(settings.gitAccounts);
    if (accounts.list.length === 0) return null;
    const key = JSON.stringify([settings.gitAccounts, currentWorkDir()]);
    if (workCache?.key === key) return workCache;
    const repos = (await scanWorkFolder(currentWorkDir())).filter((e) => e.kind === 'repo').map((e) => e.root);
    const [local, localStacks] = await Promise.all([scanMyWork(repos, 0), scanRepoStacks(repos)]);
    // GitHub 계정을 묶었으면 그 결과도(없으면 이번에 한 번 읽는다)
    let remote = await remoteWork();
    if (remote === null && accounts.logins.length > 0) {
      const r = await githubWork.scan(accounts.logins, false);
      remote = r.ok ? r.data : null;
    }
    const commits = mergeCommits(local, remote?.commits ?? []);
    const stacks = [...localStacks, ...(remote?.stacks ?? []).filter((s) => !localStacks.some((l) => s.repo.endsWith(`/${l.repo}`)))];
    const summary = summarizeWork(commits, accounts, stacks);
    if (summary.total === 0) return null;
    // 면접은 한 번에 다섯 회사가 읽어서 짧은 메모로(레포·월마다 제목 8개, 8천 자)
    workCache = { key, note: resumeNote(summary, { subjectsPerRow: 8, max: 8_000 }), facts: workFacts(summary) };
    return workCache;
  };
  // 이번에 보낸 이력서: 연차·공고(main 이 만든 것만 믿는다)·DB 를 붙인 요약
  let round: { n: number; years: number; desiredSalary: number | null; postings: Map<string, JobPosting>; note: string } | null = null;
  // N차 리뷰 기록: 평가가 끝날 때마다 main 이 붙여 저장한다(화면 값을 믿지 않음)
  const historyFile = join(dataDir, 'hiring-reviews.json');
  let hiringHistory = HiringHistory.empty();
  const historyReady = readFile(historyFile, 'utf8').then((t) => (hiringHistory = HiringHistory.from(JSON.parse(t)))).catch(() => undefined);
  const saveHistory = async (): Promise<void> => {
    await mkdir(dataDir, { recursive: true }).catch(() => undefined);
    await writeFile(historyFile, JSON.stringify(hiringHistory.toJson(), null, 2), 'utf8').catch(() => undefined);
  };
  const stageName = (id: string): string => STAGES.find((s) => s.id === id)?.label ?? id;
  const marketFile = join(dataDir, 'hiring-market.json');
  const loadMarket = async (): Promise<Market | null> => MarketDto.fromSaved(JSON.parse(await readFile(marketFile, 'utf8').catch(() => 'null')));
  const interviewEnv = async (): Promise<Record<string, string>> => ({ ...(process.env as Record<string, string>), ...(await profileResolver(home, settings.account))(currentWorkDir()).agentEnv(home) });
  const NEED_ACCOUNTS = 'Add your git accounts in Git > My work first. The recruiters read your commits from there.';
  const NEED_ROUND = 'Send your resume first.';
  ipcMain.handle(INTERVIEW_IPC.panel, () => ({
    companies: COMPANIES.map((c) => ({ id: c.id, lens: c.lens, recruiters: c.recruiters.map((r) => ({ name: r.name, title: r.title, by: r.principle.by, rule: r.principle.rule })) })),
    stages: STAGES.map((s) => ({ id: s.id, label: s.label })),
  }));
  ipcMain.handle(INTERVIEW_IPC.facts, async () => {
    const w = await myWork().catch(() => null);
    return w === null ? { ok: false, error: NEED_ACCOUNTS } : { ok: true, data: w.facts };
  });
  ipcMain.handle(INTERVIEW_IPC.prepare, async (_e, raw: unknown) => {
    const input = hiringInputOf(raw);
    if (input === null) return { ok: false, error: 'Enter your years of experience (0 to 40).' };
    workCache = null;
    const w = await myWork().catch(() => null);
    if (w === null) return { ok: false, error: NEED_ACCOUNTS };
    // 보낼 때마다 다른 회사 조건: seed 는 main 이 정한다(화면이 고르지 못하게)
    const postings = draftPostings({ years: input.years, role: input.role, seed: randomInt(1, 2 ** 31 - 1) }, await loadMarket().catch(() => null));
    const dbLine = input.dbs.length === 0 ? '' : `\n## Databases the candidate says they use (self-reported, not from git)\n${input.dbs.join(', ')}`;
    await historyReady;
    hiringHistory = hiringHistory.start({ at: new Date().toISOString(), years: input.years, role: input.role });
    await saveHistory();
    round = { n: hiringHistory.latest()!.n, years: input.years, desiredSalary: input.desiredSalary, postings: new Map(postings.map((p) => [p.id, p])), note: `${w.note}${dbLine}` };
    return { ok: true, data: { facts: w.facts, postings } };
  });
  ipcMain.handle(INTERVIEW_IPC.history, async () => {
    await historyReady;
    return hiringHistory.toJson();
  });
  ipcMain.handle(INTERVIEW_IPC.market, async () => {
    const m = await loadMarket().catch(() => null);
    return { checkedAt: m?.checkedAt ?? null, profiles: m?.profiles.length ?? 0 };
  });
  ipcMain.handle(INTERVIEW_IPC.refreshMarket, async () => {
    // 확인한 날은 이 컴퓨터 날짜(YYYY-MM-DD)
    const today = new Date().toLocaleDateString('sv-SE');
    try {
      const market = FAKE
        ? MarketDto.from({ profiles: INDUSTRY_ROLES.flatMap((i) => i.roles.map((role) => ({ industry: i.name, role, stacks: [['(test) Kotlin', 'Spring', 'MySQL']], extras: ['(test) 대용량 트래픽'], companies: ['(test) 예시회사'], sources: [{ title: '(test) 공고', url: 'https://example.com/jobs/1' }] }))) }, today)
        : await researchMarket(today, await interviewEnv(), claudeExecutable(), settings.models.sonnet);
      await mkdir(dataDir, { recursive: true });
      await writeFile(marketFile, JSON.stringify(market, null, 2), 'utf8');
      return { ok: true, data: { checkedAt: market.checkedAt, profiles: market.profiles.length } };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : 'Could not look up real postings. Check sign-in or the usage limit.' };
    }
  });
  ipcMain.handle(INTERVIEW_IPC.evaluate, async (_e, id: unknown) => {
    const c = companyOf(id);
    if (c === null) return { ok: false, error: 'Unknown company.' };
    const posting = round?.postings.get(c.id);
    if (round === null || posting === undefined) return { ok: false, error: NEED_ROUND };
    const thisRound = round;
    const keep = async (v: { stamp: 'pass' | 'hold' | 'drop'; reached: string; total: number; strengths: readonly string[]; gaps: readonly string[]; question: string; comment: string }): Promise<void> => {
      hiringHistory = hiringHistory.record(thisRound.n, { id: c.id, label: posting.label, role: posting.role, stamp: v.stamp, reached: v.reached, reachedLabel: stageName(v.reached), total: v.total, passScore: posting.rubric.passScore, languagePolicy: LANGUAGE_POLICY_LABEL[posting.rubric.languagePolicy], strengths: v.strengths, gaps: v.gaps, question: v.question, comment: v.comment });
      await saveHistory();
    };
    if (FAKE) {
      // 확인용: 회사마다 끝나는 시각을 달리해 먼저 끝난 곳부터 보이는지 본다
      const i = COMPANIES.indexOf(c);
      await new Promise((r) => setTimeout(r, 1500 + i * 1200));
      const [x, y, z] = c.recruiters;
      const fakeTotal = [80, 76, 40, 85, 60][i]!;
      const data = {
          id: c.id,
          scores: posting.rubric.criteria.map((cr) => ({ ...cr, score: fakeTotal, evidence: `(test) ${cr.label}` })),
          total: fakeTotal,
          languageMet: i !== 2,
          reached: (['assignment', 'technical', 'document', 'culture', 'document'] as const)[i]!,
          stamp: (['pass', 'pass', 'drop', 'pass', 'hold'] as const)[i]!,
          percentile: [12, 9, 40, 5, 50][i]!,
          stackHave: ['TypeScript'],
          stackMissing: posting.wants.slice(0, 2),
          comment: `(test) ${posting.label}`,
          strengths: ['tests'],
          gaps: ['no impact numbers'],
          question: 'Why?',
          notes: c.recruiters.map((r) => ({ who: r.name, note: `(test) ${r.principle.by}` })),
          evidence: ['(test) commit'],
          talk: [{ who: x!.name, text: '(test) 다 읽었어요.' }, { who: y!.name, text: '(test) 저도요.' }, { who: z!.name, text: '(test) 정리할게요.' }],
      };
      await keep(data);
      return { ok: true, data };
    }
    try {
      const v = await evaluateCompany(c.id, posting, thisRound.years, thisRound.note, await interviewEnv(), claudeExecutable(), settings.models.sonnet, undefined, thisRound.desiredSalary);
      await keep(v);
      return { ok: true, data: v };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : `${posting.label} could not answer. Check sign-in or the usage limit.` };
    }
  });
  ipcMain.handle(INTERVIEW_IPC.ask, async (_e, id: unknown, history: unknown, question: unknown) => {
    if (typeof id !== 'string' || typeof question !== 'string' || question.trim() === '') return { ok: false, error: 'Type a question first.' };
    const turns = (Array.isArray(history) ? history : []).filter((h): h is { from: 'me' | 'them'; text: string } => typeof h === 'object' && h !== null && (h.from === 'me' || h.from === 'them') && typeof h.text === 'string').slice(-8);
    const posting = round?.postings.get(id);
    if (round === null || posting === undefined) return { ok: false, error: NEED_ROUND };
    if (FAKE) return { ok: true, data: `${companyOf(id)?.recruiters[0]?.name ?? id}: (test) ${question.slice(0, 40)}` };
    try {
      return { ok: true, data: await askInterviewer(id, posting, round.years, round.note, turns, question, await interviewEnv(), claudeExecutable(), settings.models.sonnet) };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : 'The recruiters could not answer.' };
    }
  });
  ipcMain.handle(MY_WORK_IPC.resume, async (_e, note: unknown) => {
    if (typeof note !== 'string' || note.trim() === '') return { ok: false, error: 'Pick your accounts first. There is nothing to summarize yet.' };
    if (FAKE) return { ok: true, data: '## (test) Resume draft\n- Built features from the commits above.' };
    try {
      const profile = (await profileResolver(home, settings.account))(currentWorkDir());
      return { ok: true, data: await draftResume(note, { ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, claudeExecutable(), undefined, settings.models.sonnet) };
    } catch (e) {
      return { ok: false, error: e instanceof DomainError ? e.message : 'Could not write the resume draft. Check sign-in or the usage limit.' };
    }
  });
  connectorService = registerConnectorIpc(ipcMain, {
    file: join(dataDir, 'connectors.json'),
    env: accountEnv,
    executable: () => claudeExecutable(),
    openExternal: (url) => openSafe(url),
    send: (channel, view) => window?.webContents.send(channel, view),
  });
  pluginService = registerPluginIpc(ipcMain, { env: accountEnv, executable: () => claudeExecutable(), trash: (path) => shell.trashItem(path) });
  registerApiIpc(ipcMain, {
    dataDir,
    // 문서 폴더는 빼고, 작업 폴더에서 찾은 레포·폴더만(API 탭은 이 경로만 읽는다)
    listProjects: async () => (await scanWorkFolder(currentWorkDir())).filter((e) => e.kind !== 'docs').map((e) => ({ root: e.root, name: e.name, relative: e.relative })),
    saveFile: async (fileName, text) => {
      const startIn = process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? app.getPath('documents');
      const result = await dialog.showSaveDialog(window ?? undefined!, { title: 'Save requests', defaultPath: join(startIn, fileName), filters: [{ name: 'HTTP requests', extensions: ['http', 'sh'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
      if (result.canceled || !result.filePath) return null;
      writeFileSync(result.filePath, text, 'utf8');
      return result.filePath;
    },
    // AI API 시험: 케이스 만들기·수정 제안은 sonnet 단발 호출(도구 없음). 확인용 실행에서는 모델을 부르지 않는다
    testModel: FAKE
      ? FAKE_TEST_MODEL
      : {
          plan: async (prompt) => planTestCases(prompt, { model: settings.models.sonnet, env: await accountEnv(), claudeExecutable: claudeExecutable() }),
          fixes: async (prompt) => suggestFixes(prompt, { model: settings.models.sonnet, env: await accountEnv(), claudeExecutable: claudeExecutable() }),
        },
    saveReport: async (fileName, text) => {
      const startIn = process.env['RAUHA_WORK_DIR'] ?? settings.workFolder ?? app.getPath('documents');
      const result = await dialog.showSaveDialog(window ?? undefined!, { title: 'Save test report', defaultPath: join(startIn, fileName), filters: [{ name: 'Markdown', extensions: ['md'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
      if (result.canceled || !result.filePath) return null;
      writeFileSync(result.filePath, text, 'utf8');
      return result.filePath;
    },
    saveBytes: async (fileName, bytes) => {
      const result = await dialog.showSaveDialog(window ?? undefined!, { title: 'Save response', defaultPath: join(app.getPath('downloads'), fileName), properties: ['createDirectory', 'showOverwriteConfirmation'] });
      if (result.canceled || !result.filePath) return null;
      writeFileSync(result.filePath, bytes);
      return result.filePath;
    },
    pickFile: async () => {
      const result = await dialog.showOpenDialog(window ?? undefined!, { title: 'Attach a file', properties: ['openFile'] });
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
    userAgent: `rauha/${app.getVersion()}`,
  });
  ipcMain.handle(IPC.commandsSave, (_e, book: unknown) => commandStore.save(book));
  ipcMain.handle(IPC.teamGet, () => teamView(team));
  ipcMain.handle(IPC.teamApply, async (_e, op: unknown) => {
    const res = applyTeamOp(team, op);
    if (!res.ok) return res;
    team = res.settings;
    await teamStore.save(team);
    return { ok: true, view: res.view };
  });
  ipcMain.handle(IPC.defaultRulesList, () => DefaultRulesDto.view(defaultRules));
  ipcMain.handle(IPC.defaultRulesApply, async (_e, op: unknown) => {
    const res = applyDefaultRuleOp(defaultRules, op);
    if (!res.ok) return res;
    defaultRules = res.set;
    await defaultRulesStore.save(defaultRules);
    return { ok: true, rules: DefaultRulesDto.view(defaultRules) };
  });
  const rulesView = () => RuleBookDto.fromEntity(ruleBook).toJSON().rules;
  ipcMain.handle(IPC.rulesList, rulesView);
  // 사용자 말에서 배운 답변 취향: 목록 · 지우기(지우면 계정 CLAUDE.md 의 rauha 구역에서도 빠진다)
  const styleView = () => styleStore.list().map((n) => ({ id: n.id, text: n.text, quote: n.quote, topic: n.topic, weight: n.weight, lastAt: n.lastAt }));
  ipcMain.handle(IPC.styleList, async () => {
    await styleStore.ready;
    return styleView();
  });
  ipcMain.handle(IPC.styleForget, async (_e, id: unknown) => {
    if (typeof id === 'string') await styleStore.forget(id).catch(() => undefined);
    return styleView();
  });
  ipcMain.handle(IPC.rulesDraft, async (_e, sentence: unknown) => {
    if (typeof sentence !== 'string' || sentence.trim() === '') return { ok: false, error: '규칙을 말로 적어 주세요.' };
    try {
      const profile = (await profileResolver(home, settings.account))(currentWorkDir());
      const draft = await draftRule(sentence.trim().slice(0, 500), { ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, claudeExecutable(), undefined, settings.models.sonnet);
      // 폴더 이름만 말했으면 작업 폴더 안의 그 폴더 경로로 바꾼다(규칙은 경로로 범위를 가른다)
      const named = draft.scope === 'folder' && draft.path !== null ? folders().find((f) => f.name.toLowerCase() === draft.path!.toLowerCase()) : undefined;
      const scope = draft.scope === 'workspace' ? { kind: 'workspace' as const, path: currentWorkDir() } : draft.scope === 'folder' ? { kind: 'folder' as const, path: named?.root ?? draft.path ?? '' } : { kind: 'global' as const };
      return { ok: true, draft: { text: draft.text, bucket: draft.bucket, scope, tools: draft.tools, includes: draft.includes } };
    } catch (error) {
      return { ok: false, error: error instanceof DomainError ? error.message : '규칙을 정리하지 못했어요. 로그인이나 한도를 확인해 주세요.' };
    }
  });
  ipcMain.handle(IPC.rulesAdd, async (_e, rule: unknown) => {
    const tooBig = ruleSizeError(rule);
    if (tooBig !== null) return { ok: false, error: tooBig };
    try {
      const next = RuleBookDto.from({ rules: [...rulesView(), rule] }).toEntity();
      await ruleStore.save(next);
      ruleBook = next;
      return { ok: true, rules: rulesView() };
    } catch (error) {
      return { ok: false, error: error instanceof DomainError ? error.message : '규칙을 저장하지 못했어요.' };
    }
  });
  ipcMain.handle(IPC.rulesUpdate, async (_e, rule: unknown) => {
    const tooBig = ruleSizeError(rule);
    if (tooBig !== null) return { ok: false, error: tooBig };
    try {
      const id = (rule as { id?: unknown } | null)?.id;
      const replaced = typeof id === 'string' ? replaceRule(rulesView(), rule as RuleView) : null;
      if (replaced === null) return { ok: false, error: '고치려던 규칙이 없어요. 지웠거나 이미 바뀌었어요.' };
      const next = RuleBookDto.from({ rules: replaced }).toEntity();
      await ruleStore.save(next);
      ruleBook = next;
      return { ok: true, rules: rulesView() };
    } catch (error) {
      return { ok: false, error: error instanceof DomainError ? error.message : '규칙을 저장하지 못했어요.' };
    }
  });
  ipcMain.handle(IPC.rulesRemove, async (_e, id: unknown) => {
    if (typeof id === 'string') {
      ruleBook = ruleBook.remove(id);
      await ruleStore.save(ruleBook);
    }
    return rulesView();
  });
  runnerRef = runner;
  let terminalFound: TerminalRauhaFile[] = [];
  ipcMain.handle(IPC.terminalFind, async () => {
    terminalFound = await findTerminalRauha({ platform: process.platform, home, pathEnv: process.env['PATH'] ?? '' });
    return terminalFound.map((f) => ({ path: f.path, entry: f.entry }));
  });
  // 방금 찾아서 보여 준 파일 중 사용자가 확인한 것만 지운다(화면이 보낸 임의 경로는 지우지 않는다).
  ipcMain.handle(IPC.terminalRemove, (_e, paths: unknown) => {
    const wanted = Array.isArray(paths) ? paths.filter((p): p is string => typeof p === 'string') : [];
    return removeTerminalRauha(terminalFound.filter((f) => wanted.includes(f.path)));
  });
  ipcMain.handle(IPC.submit, async (_e, text: unknown, images: unknown) => {
    // 이미지는 main이 다시 검사한다(형식·장수·크기). 하나라도 이상하면 일을 받지 않는다.
    const uploads = ImageUploadDto.from(images);
    if (typeof text !== 'string' || uploads === null) return null;
    const job = await submitWithImages(text, uploads);
    return job === null ? null : (boardView(runner.board, threads).jobs.find((j) => j.id === job.id) ?? null);
  });
  /** 채팅과 질문 창이 함께 쓰는 일 넣기: 이미지를 임시 폴더에 두고 일을 넣는다(못 받으면 이미지를 지우고 null) */
  async function submitWithImages(text: string, uploads: readonly ImageUpload[]): Promise<{ id: string } | null> {
    // 폴더를 고르고 허락하기 전에는 일을 받지 않는다(엉뚱한 폴더에서 일하지 않게). 확인용 환경 변수가 있으면 건너뛴다.
    const staged = uploads.length === 0 || !submitReady() ? null : await attachments.stage(uploads).catch(() => null);
    if (uploads.length > 0 && staged === null) return null;
    const job = submitJob(text);
    if (job === null) {
      if (staged !== null) void attachments.cleanup(staged.dir).catch(() => undefined);
      return null;
    }
    learnStyle(text);
    // 일이 시작되어 이미지를 읽기 전에(첫 await 전에) 같은 틱에 등록한다
    if (staged !== null) jobImages.set(job.id, staged);
    return job;
  }
  startScreenAsk(submitWithImages);
  // 회의 정리: Sonnet 한 번(확인용 가짜 팀에서는 모델을 부르지 않는다)
  startMeeting(async (transcript, pasted) => {
    if (process.env['RAUHA_FAKE_TEAM'] !== undefined && process.env['RAUHA_MEETING_TEST'] === undefined)
      return { title: '시험 회의', summary: '시험 요약', decisions: [], myTasks: [{ text: '시험 할 일', due: null }], othersTasks: [], unsure: [] };
    const profile = (await profileResolver(home, settings.account))(currentWorkDir());
    return summarizeMeeting(transcript, myNames(), pasted, { ...(process.env as Record<string, string>), ...profile.agentEnv(home) }, claudeExecutable(), undefined, settings.models.sonnet);
  });
  // 한도 풀리면 다시 맡기기: rauha 가 켜져 있는 동안만(앱을 끄면 예약도 사라진다). 30초마다 때가 됐는지 본다
  let limitRetries = LimitRetries.empty();
  const sendRetries = () => window?.webContents.send(IPC.retries, limitRetries.view());
  ipcMain.handle(IPC.retryAtReset, (_e, id: unknown) => {
    const job = typeof id !== 'string' ? null : (runner.board.find(id) ?? chatHistory.restored().find((v) => v.id === id) ?? null);
    if (job === null || job.status !== 'stopped' || !isLimitStop(job.stopReason)) return { ok: false, error: 'Only a job stopped by the usage limit can wait for the reset.' };
    const at = retryTime(usage.current().plan, new Date());
    if (at === null) return { ok: false, error: 'Could not tell when the limit resets. Retry by hand later.' };
    limitRetries = limitRetries.schedule(job.id, job.request, at);
    sendRetries();
    return { ok: true, at: at.toISOString() };
  });
  ipcMain.handle(IPC.retryCancel, (_e, id: unknown) => {
    if (typeof id !== 'string') return;
    limitRetries = limitRetries.cancel(id);
    sendRetries();
  });
  ipcMain.handle(IPC.retriesNow, () => limitRetries.view());
  let retrying = false;
  setInterval(() => {
    if (retrying || limitRetries.size === 0 || limitRetries.due(new Date()).due.length === 0) return;
    retrying = true;
    // 맡기기 전에 한도를 다시 읽는다: 아직 다 썼으면(풀리는 때가 밀림) 그때로 다시 미룬다
    void usage
      .refresh('interval')
      .catch(() => null)
      .then(() => {
        const now = new Date();
        const { due, rest } = limitRetries.due(now);
        limitRetries = rest;
        const later = retryTime(usage.current().plan, now);
        for (const d of due) {
          if (later !== null && later.getTime() > now.getTime()) {
            limitRetries = limitRetries.schedule(d.jobId, d.request, later);
            continue;
          }
          const next = submitJob(d.request);
          if (next !== null && settings.notify.done && Notification.isSupported()) showNotice({ title: '한도가 풀려 작업을 다시 맡겼어요', body: d.request.split('\n')[0]!.slice(0, 60) }, next.id);
        }
        sendRetries();
      })
      .finally(() => (retrying = false));
  }, 30_000).unref();
  ipcMain.handle(IPC.deeper, (_e, id: unknown) => {
    const done = typeof id === 'string' ? runner.board.find(id) : null;
    if (done === null || !done.resultMeta.canGoDeeper) return null;
    const next = runner.submit(done.request, { deep: true });
    if (next === null) return null;
    const root = jobRoots.get(done.id);
    if (root !== undefined) jobRoots.set(next.id, root);
    return boardView(runner.board, threads).jobs.find((j) => j.id === next.id) ?? null;
  });
  // 이어서 묻기: 같은 레포에서, 그 태스크의 앞 대화 전체·일했던 팀원을 맥락으로 붙인 새 작업. 화면에는 사용자가 쓴 말만 요청으로 보인다.
  // inTask(태스크 안에서 보냄)면 Main 에 새 카드 없이 그 태스크 대화로 쌓인다. 앞 작업은 작업판에 없으면(앱을 다시 켬) 대화 기록에서 찾는다
  ipcMain.handle(IPC.followUp, (_e, parentId: unknown, raw: unknown, inTask: unknown) => followUpFn?.(parentId, raw, inTask) ?? null);
  followUpFn = (parentId: unknown, raw: unknown, inTask: unknown): JobView | null => {
    const text = followUpText(raw);
    if (typeof parentId !== 'string' || text === null || !submitReady()) return null;
    const live = boardView(runner.board, threads).jobs;
    const known = [...live, ...chatHistory.restored().filter((r) => !live.some((j) => j.id === r.id))].map((j) => ({ id: j.id, request: j.request, result: j.result, cast: j.cast, thread: j.thread, queuedAt: j.queuedAt }));
    const turns = threadOfTurns(known, parentId);
    if (turns.length === 0) return null;
    const rootId = turns[0]!.id;
    nextThread = { root: rootId, inTask: inTask === true };
    const next = runner.submit(text);
    nextThread = null;
    if (next === null) return null;
    // 팀원 이름 옆에 역할 id 도 적는다: 메인 Claude 가 같은 팀원(서브에이전트 subagent_type)에게 다시 넘길 수 있게
    const team = threadTeam(turns).map((r) => (Object.hasOwn(ROLE_INFO, r) ? `${ROLE_INFO[r as MemberRole].name} (${r})` : r));
    followContext.set(next.id, followUpPrompt(turns, team, text));
    learnStyle(text);
    const root = jobRepoRoots.get(parentId) ?? jobRepoRoots.get(rootId);
    if (root !== undefined) followRoot.set(next.id, root);
    return boardView(runner.board, threads).jobs.find((j) => j.id === next.id) ?? null;
  };
  ipcMain.on(IPC.stop, (_e, id: unknown) => {
    if (typeof id !== 'string') return;
    runner.stop(id);
    approvals.closeJob(id);
  });
  ipcMain.handle(IPC.boardNow, () => boardView(runner.board, threads));
  ipcMain.handle(IPC.approvalReview, async (_e, id: unknown) => {
    const pending = approvals.pending().find((p) => p.id === id);
    const root = pending === undefined ? undefined : jobRoots.get(pending.jobId);
    if (pending === undefined || root === undefined) return null;
    const summary = approvalView(pending, settings.protectedBranches).summary;
    return reviewChanges(root, settings.protectedBranches, summary.protectedBranch);
  });
  ipcMain.handle(IPC.approvalsNow, () => approvals.pending().map((p) => approvalView(p, settings.protectedBranches)));
  ipcMain.on(IPC.approvalAnswer, (_e, id: unknown, choice: unknown) => {
    if (typeof id === 'string' && typeof choice === 'object' && choice !== null && 'kind' in choice) approvals.answer(id, answerFor(choice as ApprovalChoice));
  });
  startAuth();
  ipcMain.handle(IPC.diagnosticsCopy, copyDiagnostics);
  startUpdates();
  open(runner);
  startTray();
  startDeskDelfi();
}).catch(reportStartupFailure);

/**
 * 화면 보고 묻기: 단축키 → 커서 모니터 한 장 → 떠 있는 질문 창 → 채팅과 같은 길로 일 → 답을 그 창에.
 * 시험 실행(가짜 팀·자동 실행)에서는 RAUHA_SCREEN_ASK_TEST 가 있을 때만 단축키를 건다.
 */
function startScreenAsk(submit: (text: string, uploads: readonly ImageUpload[]) => Promise<{ id: string } | null>): void {
  if (screenAsk !== null) return;
  const panel = new AskPanel({ preload: join(__dirname, 'ask-preload.cjs'), page: join(__dirname, 'renderer', 'ask.html') });
  askPanel = panel;
  screenAsk = new ScreenAsk({
    register: (acc, fire) => {
      try {
        return globalShortcut.register(acc, fire);
      } catch {
        return false;
      }
    },
    unregister: (acc) => globalShortcut.unregister(acc),
    // 확인용 실행은 사용자 화면을 찍지 않고 rauha 본 창만 찍는다
    capture: () => (process.env['RAUHA_SCREEN_ASK_TEST'] !== undefined ? captureMainWindow() : captureCursorDisplay()),
    panel,
    submit: (text, jpeg) => {
      const uploads = jpeg === null ? [] : ImageUploadDto.from([jpeg]);
      return uploads === null ? Promise.resolve(null) : submit(text, uploads);
    },
    refusal: () => (submitReady() ? null : 'Pick a work folder in rauha first.'),
    openMain: (jobId) => showFromTray(jobId === null ? null : { job: jobId }),
    openPermission: () => openScreenPermissionSettings(),
    notify: (n) => {
      if (Notification.isSupported()) new Notification({ title: n.title, body: n.body }).show();
    },
    askedFromScreen: (jobId) => deskDelfi?.askedFromScreen(jobId),
  });
  screenAsk.register(ipcMain);
  if (!isAutomatedRun(process.env) || process.env['RAUHA_SCREEN_ASK_TEST'] !== undefined) screenAsk.apply(settings.screenAsk);
  app.on('will-quit', () => globalShortcut.unregisterAll());
  // 확인용: RAUHA_SCREEN_ASK_TEST="질문" 이면 5초 뒤 단축키를 누른 것처럼 찍고 묻고, 답이 나오면 질문 창 그림을 데이터 폴더에 남긴다
  const testQuestion = process.env['RAUHA_SCREEN_ASK_TEST'];
  if (testQuestion !== undefined) void screenAskSelfTest(screenAsk, panel, testQuestion);
}

/** 스탠드업에 붙일 하루 기억: since(YYYY-MM-DD) 이후 앱·창 기록 + 회의 노트 */
async function dayLogFor(since: string): Promise<string> {
  const spans = [...activityFiles.read(since), ...(activityRecorder?.open !== null && activityRecorder?.open !== undefined ? [activityRecorder.open] : [])];
  const meetings = meetingNotesSince(join(dataDir, 'meetings'), new Date(`${since}T00:00:00`).getTime());
  return dayLogText(spans, meetings, since);
}

/** 설정의 "오늘 기록 보기" 줄들 */
function dayMemoryToday(): string[] {
  const today = localDay(Date.now());
  const open = activityRecorder?.open ?? null;
  const time = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
  return [...activityFiles.read(today), ...(open === null ? [] : [open])]
    .filter((s) => localDay(s.start) === today)
    .map((s) => `${time(s.start)}–${time(s.end)}  ${s.app}${s.title === '' ? '' : ` · ${s.title}`}`);
}

async function confirmDayMemory(): Promise<boolean> {
  const r = await dialog.showMessageBox({
    type: 'info',
    buttons: ['켜기', '취소'],
    defaultId: 0,
    cancelId: 1,
    title: '하루 기억',
    message: '맨 앞 창의 앱과 제목만 30초마다 이 PC 에 7일 보관해요. 화면은 찍지 않아요.',
    detail: '"스탠드업"이나 "오늘 한 일"이라고 물으면 git 커밋과 함께 이 기록과 회의 노트로 정리해요. 시크릿 창은 제목을 남기지 않고, 비밀번호 관리자와 제외한 앱은 적지 않아요. 설정에서 언제든 보고 지울 수 있어요.' + (process.platform === 'darwin' ? ' 맥은 화면 기록 권한이 있어야 창 제목이 남아요(없으면 앱 이름만).' : ''),
  });
  return r.response === 0;
}

/** 하루 기억 시작: 30초마다 맨 앞 창 한 번(꺼져 있으면 아무것도 안 함), 날이 바뀌면 7일 지난 기록 지우기 */
function startDayMemory(): void {
  if (activityRecorder !== null || (process.platform !== 'win32' && process.platform !== 'darwin')) return;
  let locked = false;
  powerMonitor.on('lock-screen', () => (locked = true));
  powerMonitor.on('unlock-screen', () => (locked = false));
  powerMonitor.on('suspend', () => activityRecorder?.stop());
  const recorder = new ActivityRecorder({
    reader: () => (process.platform === 'win32' ? windowsForegroundReader() : macForegroundReader()),
    write: (span) => {
      try {
        activityFiles.append(span);
      } catch (error) {
        appLog.record('main', `[하루 기억] 쓰기 실패 ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    idleSeconds: () => powerMonitor.getSystemIdleTime(),
    locked: () => locked,
    now: () => Date.now(),
    settings: () => settings.dayMemory,
  });
  activityRecorder = recorder;
  let day = localDay(Date.now());
  activityFiles.prune(day);
  const every = Number(process.env['RAUHA_DAY_MEMORY_TICK_MS']) || 30_000;
  setInterval(() => {
    const today = localDay(Date.now());
    if (today !== day) {
      day = today;
      activityFiles.prune(today);
    }
    void recorder.tick();
  }, every);
  app.on('will-quit', () => recorder.stop());
}

/** 회의 정리에 넘길 내 이름 후보: git user.name + 연결한 GitHub 로그인 */
function myNames(): string[] {
  let gitName = '';
  try {
    gitName = execFileSync('git', ['config', '--global', 'user.name'], { encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
  } catch {
    // git 이 없거나 이름을 정하지 않았다
  }
  return [...new Set([gitName, ...GitAccounts.from(settings.gitAccounts).logins].filter((n) => n !== ''))];
}

/** 트레이·델피 메뉴의 회의 항목 */
function meetingMenuItems(): MenuItemConstructorOptions[] {
  return meetingMenu(meeting?.view ?? null).map((i): MenuItemConstructorOptions => {
    if (i.kind === 'label') return { label: i.label, enabled: false };
    if (i.kind === 'start') return { label: i.label, click: () => void beginMeeting() };
    if (i.kind === 'stop') return { label: i.label, click: () => void meeting?.finish() };
    if (i.kind === 'paste') return { label: i.label, click: () => meetingWindow?.openPaste() };
    return { label: i.label, click: () => { const id = meeting?.view.failedId; if (id != null) void meeting?.retry(id); } };
  });
}

/** 회의 받아쓰기 시작: 처음 한 번은 참석자에게 알리라는 안내 */
async function beginMeeting(): Promise<void> {
  if (meeting === null || meeting.view.state !== 'idle') return;
  const seen = join(dataDir, 'meetings', '.notice-seen');
  if (!existsSync(seen) && !isAutomatedRun(process.env)) {
    const r = await dialog.showMessageBox({
      type: 'info',
      buttons: ['시작', '취소'],
      defaultId: 0,
      cancelId: 1,
      title: '회의 받아쓰기',
      message: '참석자에게 받아쓴다고 알려 주세요.',
      detail: '내 목소리(마이크)와 컴퓨터 소리를 이 컴퓨터 안에서만 받아써요. 녹음 파일은 남기지 않고, 받아쓴 글만 남아요. 받아쓰는 동안은 화면 위에 표시가 떠 있어요.',
    });
    if (r.response !== 0) return;
    mkdirSync(dirname(seen), { recursive: true });
    writeFileSync(seen, new Date().toISOString());
  }
  meeting.start();
}

/** 회의 비서: 받아쓰기(로컬 Whisper) → 끝나면 정리 → 할 일 카드 + 기록 */
function startMeeting(summarize: (transcript: string, pasted: boolean) => Promise<MeetingSummary>): void {
  if (meeting !== null) return;
  const files = new MeetingFiles(join(dataDir, 'meetings'));
  const modelDir = join(app.getPath('userData'), 'voice-models');
  const transcribers = new Map<string, LocalTranscriber>();
  const transcriber = (model: string): LocalTranscriber => {
    let t = transcribers.get(model);
    if (t === undefined) {
      t = new LocalTranscriber(modelDir, (state, detail) => appLog.record('main', `[회의] 받아쓰기 ${model} ${state}${detail === undefined ? '' : ` ${detail}`}`), model);
      transcribers.set(model, t);
    }
    return t;
  };
  const tell = (text: string): void => {
    appLog.record('main', `[회의] ${text}`);
    if (deskDelfi !== null && deskDelfi.visible) deskDelfi.tell(text);
    else if (Notification.isSupported()) new Notification({ title: '회의 비서', body: text }).show();
  };
  let wasRecording = false;
  let timer: NodeJS.Timeout | null = null;
  const win = new MeetingWindow({ preload: join(__dirname, 'meeting-preload.cjs'), page: join(__dirname, 'renderer', 'meeting.html'), recording: () => meeting?.view.state === 'recording', listen: process.env['RAUHA_MEETING_TEST'] === undefined });
  meetingWindow = win;
  win.install();
  meeting = new MeetingService({
    files,
    transcribe: (model, samples) => transcriber(model).transcribe(samples),
    requestFinish: () => meetingWindow?.requestFinish() === true,
    isReady: (model) => transcriber(model).state === 'ready',
    summarize,
    addTodo: async (card) => {
      const r = await todoService.apply({ kind: 'add', title: card.title, note: card.note, checklist: card.checklist.map((text) => ({ id: randomUUID(), text, done: false })) });
      if (!r.ok) throw new Error(r.error);
    },
    addNote: async (title, summary, notePath) => {
      const at = new Date().toISOString();
      await recordService.capture({ id: `meeting-${randomUUID()}`, request: title, result: summary, status: 'done', stopReason: null, roles: ['회의 비서'], stages: ['받아쓰기', '정리'], queuedAt: at, endedAt: at, repo: null, files: [notePath], approvals: [], direction: null });
    },
    onChange: (view: MeetingView) => {
      win.update(view);
      const recording = view.state === 'recording';
      if (recording !== wasRecording) {
        wasRecording = recording;
        deskDelfi?.pauseForMeeting(recording);
        if (recording) {
          win.openPill();
          timer = setInterval(() => void meeting?.tick(), 1000);
        } else {
          if (timer !== null) clearInterval(timer);
          timer = null;
        }
      }
      if (view.state === 'idle') win.closePill();
      refreshTray();
    },
    notify: tell,
    now: () => Date.now(),
    newId: () => `${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${randomUUID().slice(0, 8)}`,
  });
  registerMeetingIpc(ipcMain, () => meeting, () => meetingWindow, (line) => appLog.record('main', `[회의] ${line}`));
  refreshTray();
  // 지난번에 정리하지 못하고 남은 회의가 있으면 묻는다
  const left = files.unfinished();
  if (left.length > 0 && !isAutomatedRun(process.env)) {
    void dialog
      .showMessageBox({ type: 'question', buttons: ['정리하기', '나중에'], defaultId: 0, cancelId: 1, title: '회의 비서', message: `정리하지 못한 회의가 ${left.length}개 있어요. 정리할까요?`, detail: '받아쓴 글로 요약과 내 할 일을 만들어요.' })
      .then(async (r) => {
        if (r.response !== 0) return;
        for (const id of left) await meeting?.retry(id);
      });
  }
  const testWav = process.env['RAUHA_MEETING_TEST'];
  if (testWav !== undefined) void meetingSelfTest(testWav);
}

/** 확인용: RAUHA_MEETING_TEST=회의.wav(16kHz 모노) 면 그 소리를 30초씩 "상대" 조각으로 넣고 끝내기까지 돈다. 알약·결과를 데이터 폴더에 남긴다 */
async function meetingSelfTest(file: string): Promise<void> {
  const log = (text: string) => appLog.record('main', `[회의 시험] ${text}`);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(4000);
  const samples = readWav16k(readFileSync(file));
  if (samples === null || meeting === null) return log('소리 읽기 실패');
  meeting.start();
  await wait(2500);
  await writeFile(join(dataDir, 'meeting-pill.png'), (await meetingWindow?.snapshot()) ?? Buffer.alloc(0)).catch(() => undefined);
  const chunk = 16000 * 30;
  const started = Date.now();
  for (let at = 0; at < samples.length; at += chunk) await meeting.segment('them', (at / 16000) * 1000, samples.slice(at, at + chunk));
  log(`받아쓰기 ${Date.now() - started}ms (${Math.round(samples.length / 16000)}초 소리)`);
  await meeting.stop();
  log(`끝 ${JSON.stringify(meeting.view)}`);
}

/** 확인용: rauha 본 창 그림을 화면 대신 쓴다 */
async function captureMainWindow(): Promise<{ outcome: CaptureOutcome; jpeg: Uint8Array | null }> {
  const w = window;
  if (w === null || w.isDestroyed()) return { outcome: { kind: 'failed' }, jpeg: null };
  const image = await w.webContents.capturePage();
  return { outcome: { kind: 'ok', thumb: image.resize({ width: 320 }).toDataURL() }, jpeg: new Uint8Array(image.toJPEG(80)) };
}

async function screenAskSelfTest(ask: ScreenAsk, panel: AskPanel, question: string): Promise<void> {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const log = (text: string) => appLog.record('main', `[화면 질문 시험] ${text}`);
  await wait(5000);
  await ask.trigger();
  await wait(1500);
  await writeFile(join(dataDir, 'screen-ask-open.png'), (await panel.snapshot()) ?? Buffer.alloc(0)).catch(() => undefined);
  const before = new Set(runnerRef?.board.jobs.map((j) => j.id) ?? []);
  await ask.handle(ASK_IPC.submit, question, true);
  const started = Date.now();
  while (Date.now() - started < 15 * 60_000) {
    await wait(2000);
    const job = runnerRef?.board.jobs.find((j) => !before.has(j.id));
    if (job === undefined || !job.isOver) continue;
    log(`끝남 ${job.id} ${job.status}`);
    ask.reopen(job.id, boardView(runnerRef!.board, threads).jobs.find((j) => j.id === job.id) ?? null);
    await wait(2500);
    await writeFile(join(dataDir, 'screen-ask-answer.png'), (await panel.snapshot()) ?? Buffer.alloc(0)).catch(() => undefined);
    log('그림 남김');
    return;
  }
  log('시간 넘김');
}

/** 델피 빠른 창에 보일 것: 허락 기다림·지금 일 */
function quickNow(): QuickView {
  const pending = approvals.pending().map((p) => approvalView(p, settings.protectedBranches));
  const jobs = runnerRef === null ? [] : boardView(runnerRef.board, threads).jobs;
  return {
    mode: quickMode,
    notice: quickNotice,
    approvals: pending.map((v) => ({ id: v.id, who: v.roleName, headline: v.summary.headline, simple: v.ask === null })),
    job: quickJob(jobs, deskDelfi?.lastJobId ?? null),
    chat: quickChat(jobs, quickSession),
    avatar: quickAvatar(settings.chatAvatar, settings.characterSet, settings.deskPetRoles[settings.characterSet]),
    usage: { session: usage.current().plan?.session ?? null, weekly: usage.current().plan?.weekly ?? null },
  };
}

/** 허락이 새로 오면 델피가 알리고, 빠른 창이 떠 있으면 다시 그린다 */
function refreshQuick(): void {
  const n = approvals.pending().length;
  if (n > quickPending) deskDelfi?.tell('허락이 필요해요! 저를 눌러 주세요.');
  quickPending = n;
  if (quickPanel?.visible === true) quickPanel.update(quickNow());
}

/** 홈(누름)·대화창(우클릭)·할 일·메모는 늘 연다. 홈에는 허락 기다림·도는 일과 함께 세션·주간 한도가 보인다 */
function openQuick(mode: QuickMode, anchor: { x: number; y: number; width: number; height: number }): boolean {
  quickMode = mode;
  quickNotice = null;
  const view = quickNow();
  quickPanel ??= new QuickPanel({
    preload: join(__dirname, 'quick-preload.cjs'),
    page: join(__dirname, 'renderer', 'quick.html'),
    size: settings.quickChatSize,
    onSize: (size) => {
      settings = updateSettings(settings, { quickChatSize: size });
      void settingsStore.save(settings);
    },
  });
  quickPanel.open(view, anchor);
  return true;
}

function expandFromDisk(name: string, args: string): string | null {
  const rel = claudeCommandPath(name);
  if (rel === null) return null;
  for (const dir of [join(currentWorkDir(), '.claude', 'commands'), join(home, '.claude', 'commands')]) {
    const body = readSmallText(join(dir, rel));
    if (body !== null) return expandClaudeCommand(body, args.slice(0, 20_000));
  }
  return null;
}

/** 작은 창에서 친 글을 큰 창과 같은 명령 규칙으로 읽는다 */
async function readQuickInput(text: string): Promise<QuickInput> {
  const book = CommandBookDto.from(await commandStore.load()).toEntity();
  const jobs = runnerRef === null ? [] : runnerRef.board.jobs;
  return quickInput(text, book, { jobs, limit: settings.concurrency, usage: { session: usage.current().plan?.session ?? null, weekly: usage.current().plan?.weekly ?? null }, lookup: expandFromDisk });
}

/** 글이 아닌 결과(탭 열기·기록 비우기·닫기)를 처리한다. 글이면 false */
function runQuickAction(input: QuickInput): boolean {
  switch (input.kind) {
    case 'notice':
      quickSay(input.text);
      return true;
    case 'tab':
      quickPanel?.hide();
      showFromTray({ tab: input.tab });
      return true;
    case 'clear':
      void chatHistory.clear(runnerRef?.board.jobs.map((j) => j.id) ?? []).then(() => quickSay('말풍선 기록을 비웠어요.'));
      return true;
    case 'close':
      quickPanel?.hide();
      return true;
    case 'send':
      return false;
  }
}

function quickSay(text: string): void {
  quickNotice = text;
  quickPanel?.update(quickNow());
}

function registerQuickIpc(): void {
  ipcMain.on(QUICK_IPC.answer, (_e, id: unknown, kind: unknown) => {
    if (typeof id === 'string' && (kind === 'once' || kind === 'deny')) approvals.answer(id, answerFor({ kind }));
  });
  ipcMain.on(QUICK_IPC.followUp, (_e, jobId: unknown, text: unknown) => {
    void (async () => {
      const input = typeof text === 'string' ? await readQuickInput(text) : null;
      if (input !== null && runQuickAction(input)) return;
      quickSay(followUpFn?.(jobId, input?.kind === 'send' ? input.text : text, true) == null ? '보내지 못했어요. rauha 에서 이어 주세요.' : '보냈어요.');
    })();
  });
  ipcMain.on(QUICK_IPC.add, (_e, kind: unknown, text: unknown) => {
    if (typeof text !== 'string') return;
    const done = kind === 'memo'
      ? memoService.apply({ kind: 'add', text }).then((r) => (r.ok ? '메모를 남겼어요.' : r.error))
      : addOneTodo({ title: text.trim().slice(0, 200), note: '', checklist: [] }).then(() => '할 일에 넣었어요.');
    void done.catch((e: unknown) => (e instanceof Error ? e.message : String(e))).then(quickSay);
  });
  ipcMain.on(QUICK_IPC.openMain, (_e, jobId: unknown) => {
    quickPanel?.hide();
    showFromTray(typeof jobId === 'string' ? { job: jobId } : null);
  });
  ipcMain.on(QUICK_IPC.hide, () => quickPanel?.hide());
  ipcMain.on(QUICK_IPC.say, (_e, text: unknown) => {
    if (typeof text !== 'string' || text.trim() === '') return;
    void (async () => {
      const input = await readQuickInput(text);
      if (runQuickAction(input) || input.kind !== 'send') return;
      const to = quickNow().chat.replyTo;
      const sent = to === null ? submitJob(input.text) : followUpFn?.(to, input.text, true);
      if (sent == null) quickSay('보내지 못했어요. rauha 에서 폴더를 먼저 골라 주세요.');
    })();
  });
  ipcMain.on(QUICK_IPC.session, (_e, id: unknown) => {
    quickSession = typeof id === 'string' ? id : null;
    quickNotice = null;
    quickPanel?.update(quickNow());
  });
  ipcMain.on(QUICK_IPC.menu, () => {
    quickPanel?.hide();
    void deskDelfi?.showMenu();
  });
  ipcMain.on(QUICK_IPC.fit, (_e, h: unknown) => quickPanel?.fit(Number(h)));
  ipcMain.on(QUICK_IPC.resize, (_e, w: unknown, h: unknown) => quickPanel?.resize(w, h));
  ipcMain.on(QUICK_IPC.pin, (_e, on: unknown) => quickPanel?.pin(on));
  ipcMain.on(QUICK_IPC.collapse, (_e, on: unknown) => quickPanel?.collapse(on));
}

/** 델피 우클릭 "탭 바로가기": 탭 열기 + Docker 컨테이너 시작·정지·재시작(1.5초 안에 못 읽으면 탭 열기만) */
async function petToolMenu(): Promise<MenuItemConstructorOptions[]> {
  const tabs: MenuItemConstructorOptions[] = PET_TABS.map((t) => ({ label: `${t.label} 탭 열기`, click: () => showFromTray({ tab: t.tab }) }));
  const docker = dockerRef;
  if (docker === null) return tabs;
  const read: Promise<PetDocker> = docker.containers().then((r) => (r.ok ? { kind: 'ok', containers: r.data.containers } : { kind: 'failed', reason: r.failure.title }));
  const slow = new Promise<PetDocker>((r) => setTimeout(() => r({ kind: 'slow' }), 1500));
  const menu = petDockerMenu(await Promise.race([read, slow]).catch((): PetDocker => ({ kind: 'failed', reason: 'Docker 를 읽지 못했어요' })));
  const run = (action: ContainerAction, id: string, name: string): void =>
    void docker[action](id).then((r) => deskDelfi?.tell(r.ok ? `${name} ${ACTION_LABEL[action]}했어요.` : `${name} ${ACTION_LABEL[action]} 실패: ${r.failure.title}`));
  const containers: MenuItemConstructorOptions[] = menu.items.map((c) => ({ label: c.label, submenu: c.actions.map((a) => ({ label: ACTION_LABEL[a], click: () => run(a, c.id, c.label.slice(2)) })) }));
  return [
    ...tabs,
    { type: 'separator' },
    { label: menu.summary, enabled: false },
    ...containers,
    ...(menu.more > 0 ? [{ label: `그 밖 ${menu.more}개는 Docker 탭에서`, click: () => showFromTray({ tab: 'docker' }) }] : []),
  ];
}

/** 바탕화면 델피: 시험 실행(가짜 팀)에서는 띄우지 않는다(RAUHA_DESK_DELFI=1 이면 띄운다) */
function startDeskDelfi(): void {
  if (deskDelfi !== null || (isAutomatedRun(process.env) && process.env['RAUHA_DESK_DELFI'] !== '1')) return;
  deskDelfi = new DeskDelfi({
    preload: join(__dirname, 'pet-preload.cjs'),
    page: join(__dirname, 'renderer', 'pet.html'),
    dataDir,
    modelDir: join(app.getPath('userData'), 'voice-models'),
    submit: (text) => submitJob(text),
    openMain: (jobId) => showFromTray(jobId === null ? null : { job: jobId }),
    meetingItems: () => meetingMenuItems(),
    openQuick: (mode, anchor) => openQuick(mode, anchor),
    toolItems: () => petToolMenu(),
    openAsk: (jobId) => screenAsk?.reopen(jobId, runnerRef === null ? null : (boardView(runnerRef.board, threads).jobs.find((j) => j.id === jobId) ?? null)),
    log: (text) => appLog.record('main', `[델피] ${text}`),
    look: () => ({ characterSet: settings.characterSet, role: settings.deskPetRoles[settings.characterSet] ?? 'intake' }),
    changed: () => refreshTray(),
    // 확인용 실행(RAUHA_DISPLAY=2)은 그 모니터에서 돌아다닌다
    area: () => {
      const all = workAreas();
      const n = Number(testDisplay(process.env));
      return (Number.isInteger(n) && n >= 1 ? all[n - 1] : undefined) ?? all[0]!;
    },
    areaAt: (point) => screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) }).workArea,
    nextArea: (current) => {
      const all = workAreas();
      const i = all.findIndex((a) => a.x === current.x && a.y === current.y && a.width === current.width && a.height === current.height);
      return all[(i + 1) % all.length] ?? current;
    },
  });
  deskDelfi.register(ipcMain);
  registerQuickIpc();
  deskDelfi.start();
  refreshTray();
  // 확인용: RAUHA_DELFI_FEED=a.wav;b.wav 면 진짜 마이크 대신 그 소리(16kHz 모노)를 차례로 들려준다.
  // RAUHA_DELFI_TRAIN=t1.wav;t2.wav;t3.wav 면 먼저 그 소리로 이름을 녹음한다. 소리마다 델피 창 그림을 데이터 폴더에 남긴다.
  const feed = app.isPackaged ? undefined : process.env['RAUHA_DELFI_FEED'];
  if (feed !== undefined) {
    const desk = deskDelfi;
    const files = (v: string | undefined) => (v ?? '').split(';').filter((f) => f !== '');
    const hear = async (file: string, shot: string) => {
      const samples = readWav16k(readFileSync(file));
      appLog.record('main', `[델피] 시험 소리 ${basename(file)} ${samples === null ? '읽기 실패' : `${samples.length} 샘플`}`);
      if (samples !== null) await desk.feed(samples).catch((e: unknown) => appLog.record('main', `[델피] 시험 실패 ${String(e)}`));
      await new Promise((r) => setTimeout(r, 1500));
      await desk.snapshot(join(dataDir, shot)).catch(() => undefined);
    };
    setTimeout(() => {
      void (async () => {
        await desk.snapshot(join(dataDir, 'delfi-0.png')).catch(() => undefined);
        const train = files(process.env['RAUHA_DELFI_TRAIN']);
        if (train.length > 0) desk.beginTrainingForTest();
        for (const [i, file] of train.entries()) await hear(file, `delfi-train-${i + 1}.png`);
        for (const [i, file] of files(feed).entries()) await hear(file, `delfi-${i + 1}.png`);
        appLog.record('main', '[델피] 시험 소리 끝');
      })();
    }, 4000);
  }
}
app.on('window-all-closed', () => {
  if (quitWhenAllClosed(process.platform)) app.quit();
});
// macOS: Dock 아이콘을 눌렀을 때 창이 없으면 다시 연다.
app.on('activate', () => {
  if (window === null && runnerRef !== null) open(runnerRef);
});
