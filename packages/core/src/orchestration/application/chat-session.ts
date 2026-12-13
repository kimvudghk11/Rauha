import type { AnalysisPort } from '../../analysis/application/ports.js';
import { AnalysisReach } from '../../analysis/domain/analysis-reach.js';
import type { DesignPort } from '../../design/application/design.service.js';
import { DesignDocDto } from '../../design/application/dto/design.dto.js';
import type { KnowledgePort } from '../../knowledge/application/ports.js';
import type { MemoryPort } from '../../memory/application/memory.port.js';
import { continuable, recallBlock, WorkMemory, type MemoryEntry, type Recall } from '../../memory/domain/work-memory.js';
import { citedPaths, FactCheck, normalizeUrl, type CheckedClaim } from '../domain/fact-check.js';
import { LearningBook } from '../domain/learning-book.js';
import { RepoPaths } from '../domain/repo-paths.js';
import { StackTrace } from '../domain/stack-trace.js';
import { Standup, type StandupRepo } from '../domain/standup.js';
import { TodoAsk, type TodoCard, type TodoItem } from '../domain/todo-ask.js';
import { RepoDigest, type DigestRepo } from '../domain/repo-digest.js';
import { TodoItemsDto } from './dto/todo-items.dto.js';
import type { CompanyEntry } from '../domain/company-book.js';
import { answerDepthOf, asksArchitecture, greetingReply, sameQuestionKey, wantsToProceed } from '../domain/question-hint.js';
import type { ModelTier } from '../domain/team.js';
import { AnswerDto } from './dto/answer.dto.js';
import { CoverageDto } from './dto/coverage.dto.js';
import type { RequestCoverage } from '../domain/request-coverage.js';
import type { MemberRole, RoleSetting, RoleSettingsDto } from './dto/role-settings.dto.js';
import type { AnswerSession, ChatSnapshot, LastAnswer } from './dto/chat-snapshot.dto.js';
import { FilesBlockDto } from './dto/files-block.dto.js';
import { ReviewReportDto } from './dto/review-report.dto.js';
import { RouteDto, type Route } from './dto/route.dto.js';
import { DirectChain } from '../domain/direct-chain.js';
import { DirectCrew } from '../domain/direct-crew.js';
import { DirectAnswerDto } from './dto/direct-answer.dto.js';
import { ANSWER_SCHEMA, DIRECT_SCHEMA, TODO_SCHEMA, OPS_SCHEMA, PUBLISH_SCHEMA, REVIEWER_REPORT_SCHEMA, ROUTE_SCHEMA, WRITER_SCHEMA } from './dto/schemas.js';
import { WriterReportDto } from './dto/writer-report.dto.js';
import { OpsReportDto } from './dto/ops-report.dto.js';
import { PublishReportDto } from './dto/publish-report.dto.js';
import type { RunContextBlocks, RunOutcome } from './minimal-loop.service.js';
import type { SessionBudget } from '../domain/session-budget.js';
import { ToolKits } from '../domain/tool-kit.js';
import { CompanyDesk } from './company-desk.js';
import { CONTINUE_NOTE, type DeskHost, type Known, type MemberOptions } from './desk-host.js';
import { DesignDesk } from './design-desk.js';
import { DocumentDesk } from './document-desk.js';
import { ManyRepoDesk, type RepoRunner } from './many-repo-desk.js';
import { ToolTally, type ToolCount } from '../domain/tool-tally.js';
import type { CompanyBookPort, LearningPort, MemberResult, PreparedCall, ProgressPort, TeamMemberPort, UserPort, WorkspacePort } from './ports.js';
import { stoppedMember } from './member-stop-note.js';
import { PastReference } from '../domain/past-reference.js';
import { conversationBlock } from './prompt-blocks.js';
import type { DesignTaskResult, TurnOutcome } from './turn-outcome.js';

export type { RunContextBlocks };


/** 팀장에게 넘길 앞 대화 턴 수 */
const CONVERSATION_TURNS = 6;
/** 결과 글을 얼마나 남기고 넘기는지. 바로 앞 턴은 길게("두 번째 거 더 자세히"가 가리키는 곳이 거기다), 그 전은 짧게. */
const KEPT_RESULT_CHARS = 1200;
/** 요청 항목 표에 팀이 더 하면 끝나는 것이 남았을 때 같은 팀원을 다시 부르는 최대 횟수. 앞 세션을 이어 하니 한 번이면 충분하다(2026-11-22 실측: 두 번이면 깊은 질문 하나에 답변 팀원 3번) */
const FOLLOW_UPS = 1;
/**
 * 앞 답이 읽은 양(입력+캐시 읽기, 모든 턴 합)이 이보다 크면 마저 하기를 자동으로 부르지 않는다.
 * 2026-11-22 실측: 깊은 질문(43만)·아키텍처(39만)에서 마저 하기가 큰 대화를 다시 읽고 답 전체를 다시 써서 본 답보다 비쌌고,
 * 10만짜리 이어지는 질문에서도 이어 부른 세션이 캐시를 못 타 17만을 새로 써서 본 답(0.28)의 2.7배(0.76)였다.
 */
const FOLLOW_UP_CONTEXT_MAX = 60_000;

/** 답 결과에 얹을 "찾아본 것" 한 줄. 도구를 쓰지 않았으면 키 자체가 없다. */
function toolsPart(tools: readonly ToolCount[] | undefined): { toolsLine?: string } {
  const toolsLine = ToolTally.shownLine(tools);
  return toolsLine === undefined ? {} : { toolsLine };
}
const OLDER_RESULT_CHARS = 300;
/** 기억 묶음 글자 수 상한 */
const MEMORY_CHARS = 3000;
const CANDIDATES = 3;
/** 에러 글이 가리키는 파일마다 붙이는 최근 커밋 수 */
const TRACE_COMMITS = 3;

export type { DesignTaskResult, TurnOutcome } from './turn-outcome.js';

export interface ChatSessionDeps {
  /** 요청 하나를 돌릴 최소 루프. carried = 세션 중 rauha가 남긴 파일(그 위에서 이어 일함). */
  readonly newLoop: (carried: ReadonlyMap<string, string>) => { run(request: string, context: RunContextBlocks): Promise<RunOutcome> };
  readonly team: TeamMemberPort;
  /** snapshot이 있으면 분석 문서를 세션이 남긴 파일(carried)로 등록해, 승인한 계획의 구현이 새 파일 때문에 거절되지 않게 한다. */
  readonly workspace: Pick<WorkspacePort, 'readFile' | 'reviewChanges'> & Partial<Pick<WorkspacePort, 'snapshot' | 'listFiles' | 'recentCommits'>>;
  readonly memory: MemoryPort;
  readonly user: UserPort;
  readonly progress: ProgressPort;
  readonly roles: RoleSettingsDto;
  readonly now: () => number;
  readonly newId: () => string;
  readonly today: () => string;
  /** 지금 날짜와 시각을 사람이 읽는 글로(시간대 포함). 컴퓨터 시계에서 읽은 값이라 답변 팀원이 그대로 쓴다. */
  readonly nowText: () => string;
  /** 저장소 지식. 있으면 답변 팀원 메시지 맨 앞에 넣고 답에 기준을 밝힌다. 라우터에는 넣지 않는다. */
  readonly knowledge?: KnowledgePort;
  /** 작업 공간에서 이 세션의 저장소 이름. 여러 저장소 답의 기준에 쓴다. */
  readonly repoName?: string;
  /** 작업 공간 폴더(rauha를 띄운 폴더)와 그 안의 저장소들. 저장소가 둘 이상이면 답변·문서 팀원에게 알려 폴더 위치를 잘못 말하지 않게 한다. */
  /** 팀원이 일하는 작업 폴더. 문서 팀원이 절대 경로로 보고한 파일을 작업 폴더 기준으로 풀 때 쓴다(없으면 상대 경로로 보고한 것만 받는다). */
  readonly workRoot?: string | undefined;
  readonly folder?: { readonly root: string; readonly repos: readonly { readonly name: string; readonly root: string }[] } | undefined;
  /** 작업 공간의 다른 저장소들의 저장해 둔 지식. 한 번 읽은 저장소를 질문·일마다 다시 읽지 않게 깊은 일에 붙인다. 없으면 붙이지 않는다. */
  readonly workspaceKnowledge?: (() => Promise<readonly WorkspaceKnown[]>) | undefined;
  /** "투두 정리해줘"로 뽑은 할 일을 할 일 탭에 카드 하나(여럿이면 체크리스트)로 넣는다. 없으면 이 요청도 평소처럼 라우터로 간다. */
  readonly addTodos?: ((card: TodoCard) => Promise<void>) | undefined;
  /** 할 일 탭에 이미 있는 끝나지 않은 할 일(카드 제목·안 끝난 체크리스트 글). 같은 할 일을 다시 넣지 않으려고 쓴다. */
  readonly openTodos?: (() => Promise<readonly string[]>) | undefined;
  /** 저장소마다 최근 커밋·태그·CHANGELOG 앞부분(rauha 가 git·파일로 읽음). 없으면 팀원이 직접 저장소를 뒤진다. */
  readonly repoDigest?: (() => Promise<readonly DigestRepo[]>) | undefined;
  /** 할 일 파일 읽기(작업 폴더·작업 공간 폴더 안, 비밀 파일 제외). 없으면 이 저장소 파일만 읽는다. */
  readonly readWorkspaceFile?: ((path: string) => Promise<string | null>) | undefined;
  /** 사용자가 고른 작업 공간 폴더(레포가 하나여도). 할 일 파일을 찾을 때 함께 읽는다. */
  readonly workspaceRoot?: string | undefined;
  /** 스탠드업·퇴근 정리에 쓸 저장소별 내 커밋·브랜치·커밋 안 한 변경(since: YYYY-MM-DD). 없으면 답변 팀원이 직접 git 을 본다. */
  readonly workLog?: ((since: string) => Promise<readonly StandupRepo[]>) | undefined;
  /** 하루 기억(데스크톱): 그 기간 앱·창 제목 기록과 회의 노트 글(없으면 빈 글). 스탠드업 git 사실 뒤에 붙는다 */
  readonly dayLog?: ((since: string) => Promise<string>) | undefined;
  /** 분석 흐름(조사 → 방향 비교 → 설계·계획 → 승인하면 구현). 없으면 디버깅·위험 점검은 지금처럼 팀원 한 번 호출이다. */
  readonly analyst?: AnalysisPort | undefined;
  /** 설계 대화. 없거나 사용자와 주고받을 화면이 없으면 기능 요청도 바로 작업으로 진행한다. */
  readonly designer?: DesignPort | undefined;
  /** 구독 한도를 얼마나 썼는지. 빠듯하면 부서장이 sonnet으로, 위험하면 큰 요청을 미룬다. 없으면 넉넉하다고 본다. */
  readonly budget?: () => SessionBudget;
  /** 회사 장부. 있으면 부서 팀원 입력에 이미 정한 것을 싣고, 부서 결과를 요약해 남긴다. */
  readonly company?: CompanyBookPort;
  /** 학습 노트. 있으면 작업이 끝날 때 쓰인 패턴과 이유를 모아 둔다(새 호출 없이). */
  readonly learning?: LearningPort;
  /**
   * true 면 메인 채팅 기본이 "원문 그대로": 사용자 말을 고치지 않고 Claude 세션 하나(direct)에 보낸다.
   * 라우터·답변 틀·키워드 가로채기를 거치지 않는다. 팀 흐름은 handle(..., 'team') 으로 시킬 때만.
   */
  readonly direct?: boolean;
}

/** 함께 묻는 다른 저장소가 이 수를 넘으면 그 저장소들의 지식은 미리 만들지 않는다(저장소마다 조사 팀원이 돌아 오래 걸린다). 답변 팀원이 직접 읽는다. */
const ALSO_KNOWLEDGE_MAX = 3;

/** 여러 저장소에 걸친 질문에서 함께 읽을 다른 저장소 */
/** 작업 공간 저장소 하나의 저장해 둔 지식(파일에서 읽기만, 모델 호출 없음). 아직 파악하지 않았으면 block 은 null */
export interface WorkspaceKnown {
  readonly name: string;
  readonly block: string | null;
}

/** 이어지는 질문이 앞 답의 세션을 잇는 횟수와 시간 상한 */
const CHAIN_MAX = 4;
const CHAIN_MS = 30 * 60 * 1000;
/** 앞 답 때 모습으로 남겨 둘 커밋 안 한 파일 수 상한(넘으면 바뀐 파일을 알려 주지 않는다) */
const CHAIN_FILES_MAX = 200;
/** 이을 앞 대화 크기 상한(입력 + 캐시 읽기 토큰). "더 깊게"는 opus 라 더 작게 */
const CHAIN_CONTEXT_MAX = 120_000;
const DEEPER_CONTEXT_MAX = 60_000;
const CHAIN_NOTE = '같은 대화의 다음 질문입니다. 앞에서 읽은 파일과 저장소 지식은 다시 열지 말고, 이 질문에 새로 필요한 것만 여세요.';
const DEEPER_NOTE = '같은 질문을 더 깊게 다시 답합니다. 앞 답에서 빠졌거나 확인하지 않은 것을 확인해 더 정확하고 자세하게 답하세요. 이미 읽은 파일은 다시 열지 마세요.';
/** 지금 누가 잇고 있는 답 세션. 앱은 같은 저장본으로 여러 일을 동시에 돌리므로, 같은 세션을 둘이 동시에 이으면 대화가 꼬인다 */
const CHAINS_IN_USE = new Set<string>();

/** 작업 공간 지식 묶음의 전체 상한(저장소마다 상한은 지식을 읽어 오는 쪽이 정한다) */
const WORKSPACE_KNOWLEDGE_CHARS = 18_000;

export interface AlsoRepo {
  readonly name: string;
  readonly root: string;
  readonly knowledge: KnowledgePort | null;
  /** 그 저장소의 세션으로 작업 하나를 한다(여러 저장소를 함께 고칠 때). 없으면 그 저장소는 고칠 수 없다. */
  readonly work?: (request: string, block: string) => Promise<TurnOutcome>;
  /** 그 저장소의 파일 읽기(근거 확인용, 읽기 전용). 비밀 파일·그 저장소 밖은 null. 없으면 그 저장소를 근거로 든 인용은 확인하지 못한다. */
  readonly read?: (path: string) => Promise<string | null>;
}

/** 요청이 함께 가리킨 다른 저장소를 접수 팀장에게 알리는 블록. 읽기 전용 참고이고 고치는 곳은 이 저장소뿐이다. */
function referenceBlock(others: readonly AlsoKnown[]): string {
  const lines = others.map((o) => `- ${o.name} (${o.root})`);
  const knowledge = others.map((o) => o.known?.block ?? '').filter((b) => b !== '');
  return [
    '<other_repos>',
    '요청이 함께 가리킨 다른 저장소입니다. 읽기 전용 참고예요: 그 저장소 파일은 고치지 않고, 업무 범위와 수용 기준은 이 저장소 안에서만 정하세요. 사용자가 그쪽도 고치길 원하면 저장소마다 따로 요청해 달라고 알려 주세요.',
    ...lines,
    ...knowledge,
    '</other_repos>',
  ].join('\n');
}

/** 함께 읽을 저장소와 그 지식(없으면 null) */
/** 답변 팀원을 부른 결과. again 은 같은 메시지에 덧붙여 한 번 더 부른다(빠진 항목 마저 하기). */
interface Asked {
  readonly result: MemberResult;
  readonly recalls: Recall[];
  readonly basis: string | null;
  readonly again: (more: readonly string[]) => Promise<MemberResult>;
}

interface AlsoKnown {
  readonly name: string;
  readonly root: string;
  readonly known: Known | null;
}

/** 레포 하나만 열린 세션의 팀원 안내. 옆 레포를 "없다"고 단정하지 않고 상위 폴더를 열도록 돕게 한다. */
const SINGLE_REPO_NOTE =
  "This session can read only this one repository's folder. If the user names another repository or folder that is not inside it, do not say it does not exist or that you cannot find it: it is outside the folder this session can read. Say so, and tell the user to open the parent folder as the working folder so both repositories can be read. Answer in the user's language (Korean for a Korean user).";

const MANY_REPO_WORK = '여러 저장소를 한 번에 고치는 일은 아직 하지 않아요. 저장소마다 나눠서 요청해 주세요.';

/** 한도가 위험해 미뤄 둔 큰 요청. 사용자가 "그래도 진행"이라고 하면 이것을 그대로 한다. */
interface HeldRequest {
  readonly input: string;
  readonly route: Route;
}

/** 같은 질문을 다시 했을 때 앞 답을 다시 보여 주는 시간 */
const REPEAT_WINDOW_MS = 30 * 60_000;


interface Turn {
  readonly input: string;
  readonly result: string;
}

/** 끝난 실행 → 기억 그래프 점과 선. 대화 세션과 한 번 실행(-p)이 같은 규칙으로 남긴다. */
export function workMemoryFrom(outcome: RunOutcome, p: { id: string; at: string; request: string; extendsWork: string | null }): MemoryEntry {
  return WorkMemory.fromWork({
    id: p.id,
    at: p.at,
    title: outcome.title,
    request: p.request,
    status: outcome.status,
    changedFiles: outcome.changedInRun.filter((c) => c.kind !== 'deleted').map((c) => c.path),
    lockedTests: outcome.lockedTests,
    decisions: outcome.facts.checked.filter((c) => c.kind === 'decision').map((c) => ({ text: c.text, verified: !c.isGuess, rejected: null })),
    assumptions: outcome.assumptions.map((a) => ({ question: a.question, chosen: a.chosen })),
    extendsWork: p.extendsWork,
    basis: outcome.basis,
  });
}

/**
 * 대화 모드 한 세션. 입력마다 라우터가 작업/질문을 가르고, 작업은 최소 루프로, 질문은 답변 팀원으로 보낸다.
 * 끝난 일은 기억 그래프에 남긴다. /clear는 세션 대화만 비우고 기억과 이어 일할 파일은 둔다.
 */
export class ChatSession {
  private turns: Turn[] = [];
  /** 세션 중 rauha가 바꾼 파일 → 마지막으로 남긴 내용 값 */
  private carried = new Map<string, string>();
  private costUsd = 0;
  private readonly calls: Record<ModelTier, number> = { sonnet: 0, opus: 0, fable: 0 };
  private lastTitle: string | null = null;
  /** 답한 뒤 배경 조사를 이미 시작했는지 */
  private surveyed = false;
  /** 마지막 답이 연 파일·인용한 파일(작업 폴더 기준) */
  private lastOpened: readonly string[] = [];
  /** 이번 차례에 붙일 작업 공간 지식 묶음(깊은 일에서만 채운다) */
  private workspaceKnown = '';
  /** 마지막 깊은 답의 세션(이어지는 질문이 잇는다). 다른 일을 하면 버린다 */
  private answerChain: AnswerSession | null = null;
  /** 바로 앞 답(가벼운 답 포함)의 세션과 그 질문. "더 깊게"로 같은 질문을 다시 물으면 잇는다 */
  private lastAnswer: LastAnswer | null = null;
  private held: HeldRequest | null = null;
  /** 방금 한 질문과 그 답. 코드를 바꾸는 일이 있거나 /clear 하면 비운다. */
  private answered = new Map<string, { answer: string; at: number }>();

  /** 회사 부서가 하는 일(기획·디버깅·위험 점검·부서장 배분·런칭). 호출과 비용 합산은 세션이 빌려준다. */
  private readonly desk: CompanyDesk;
  /** 코드가 아닌 결과물(문서)을 쓰는 일 */
  private readonly documents: DocumentDesk;
  /** 기능 요청의 설계 대화와 승인된 설계의 작업 돌리기. 설계 팀원이 없으면 없다. */
  private readonly designs: DesignDesk | null;
  /** 여러 저장소를 함께 고치는 요청 */
  private readonly repos: ManyRepoDesk;

  private constructor(private readonly deps: ChatSessionDeps) {
    const host: DeskHost = {
      member: (role, parts, schema, options) => this.member(role, parts, schema, options),
      settle: (label, input, answer, remembered, started, costBefore, cited, tools) => this.settle(label, input, answer, remembered, started, costBefore, cited, tools),
      spent: () => this.costUsd,
      workspaceBlock: () => this.workspaceBlock(),
    };
    this.repos = new ManyRepoDesk(host, { progress: deps.progress, now: deps.now, ...(deps.budget !== undefined ? { budget: deps.budget } : {}) });
    this.desk = new CompanyDesk(host, { today: deps.today, now: deps.now, progress: deps.progress, budget: deps.budget, company: deps.company });
    this.designs =
      deps.designer === undefined
        ? null
        : new DesignDesk(
            {
              knowledge: () => this.knowledgeOf(),
              memoryBlock: async (input) => {
                const block = recallBlock(await this.deps.memory.search(input, CANDIDATES), MEMORY_CHARS);
                return block !== '' ? `<memory>\n기억된 지난 작업과 그때의 결정입니다.\n${block}\n</memory>` : null;
              },
              work: async (request, block) => (await this.work(request, null, null, block)),
              charge: (cost) => {
                this.costUsd += cost.costUsd;
                this.calls[cost.tier] += cost.calls;
              },
              remember: (question, answer, basis) => this.deps.memory.save(WorkMemory.fromAnswer({ id: this.deps.newId(), at: this.at(), question, answer, citedFiles: [], basis })),
              noteTurn: (input, result) => void this.turns.push({ input, result }),
            },
            { designer: deps.designer, repoName: deps.repoName, progress: deps.progress, now: deps.now },
          );
    this.documents = new DocumentDesk({ ...host, titled: (title) => (this.lastTitle = title), wrote: (files) => this.carryWritten(files) }, { today: deps.today, progress: deps.progress, repoName: deps.repoName, folder: () => this.deps.folder, knownOf: async (name) => (await this.deps.workspaceKnowledge?.())?.find((k) => k.name === name)?.block ?? null });
  }

  /** 팀원을 미리 띄우지 않는다: 쓰이지 않을 호출이 한도를 쓰지 않게, 라우터 판정이 끝난 뒤에만 부른다. */
  static start(deps: ChatSessionDeps): ChatSession {
    return new ChatSession(deps);
  }

  /** 저장해 둔 대화를 이어 연다(rauha --continue, /update 뒤). 앞 대화와 이어 일할 파일을 그대로 쓴다. */
  static resume(deps: ChatSessionDeps, snapshot: ChatSnapshot): ChatSession {
    const session = ChatSession.start(deps);
    session.turns = snapshot.turns.map((t) => ({ input: t.input, result: t.result }));
    session.carried = new Map(snapshot.carried);
    session.lastTitle = snapshot.lastTitle;
    session.answerChain = snapshot.answerSession ?? null;
    session.lastAnswer = snapshot.lastAnswer ?? null;
    return session;
  }

  /** 다시 열 때 필요한 상태. savedAt: ISO 시각 */
  snapshot(savedAt: string): ChatSnapshot {
    return {
      version: 1,
      turns: [...this.turns],
      carried: [...this.carried],
      lastTitle: this.lastTitle,
      savedAt,
      ...(this.answerChain !== null ? { answerSession: this.answerChain } : {}),
      ...(this.lastAnswer !== null ? { lastAnswer: this.lastAnswer } : {}),
    };
  }

  /**
   * 라우터가 입력 종류와 질문 깊이를 판정한 뒤에만 팀원을 부른다(버려지는 호출 없음).
   * force 'deep': 라우터 없이 같은 질문을 deep으로 다시 답한다("더 깊게 알아볼까요?").
   */
  async handle(input: string, also: readonly AlsoRepo[] = [], force?: 'design' | 'deep' | 'team'): Promise<TurnOutcome> {
    const started = this.deps.now();
    const conversation = this.conversation();
    const heldRequest = this.held;
    this.held = null;
    if (heldRequest !== null && wantsToProceed(input)) return this.rerun(heldRequest, conversation, started);
    // 원문 그대로: 같은 말을 다시 해도 앞 답을 꺼내 주지 않는다("확인해줘"를 다시 하면 다시 확인해야 한다)
    const direct = this.deps.direct === true && force !== 'team' && force !== 'design';
    const again = force === 'deep' || direct ? null : this.repeated(input);
    if (again !== null) return { kind: 'answer', answer: again, checked: [], costUsd: 0, durationMs: 0, basis: null };
    // "ㅎㅇ"·"고마워" 같은 정해 둔 인사는 라우터도 답변 팀원도 부르지 않고 바로 답한다(세션을 쓰지 않는다)
    const hello = force === undefined ? greetingReply(input) : null;
    if (hello !== null) {
      this.turns.push({ input, result: `답: ${hello}` });
      return { kind: 'answer', answer: hello, checked: [], costUsd: 0, durationMs: this.deps.now() - started, basis: null };
    }
    // /design: 라우터를 거치지 않고 바로 설계부터 한다.
    if (force === 'design') {
      if (also.length > 0) return { kind: 'notice', message: MANY_REPO_WORK };
      return this.canDesign() ? this.designs!.run(input, conversation, started) : { kind: 'notice', message: '설계 대화는 터미널 대화 모드에서만 할 수 있어요.' };
    }
    // 원문 그대로: 사용자 말을 Claude 세션 하나에 그대로 보낸다. 무엇을 할지는 Claude 가 원문을 보고 정한다
    if (direct) return this.direct(input, conversation, also, started, force === 'deep');
    // "투두 정리해줘", "내일 업무 정리": 라우터를 거치지 않고 사용자 말에서 할 일을 뽑아 할 일 탭에 넣는다
    if (force !== 'deep' && this.deps.addTodos !== undefined && TodoAsk.asks(input)) return this.todos(input, conversation, started);
    let route: Route;
    if (force === 'deep') {
      route = RouteDto.deepQuestion();
    } else {
      const routed = await this.member('router', [conversationBlock(conversation), `<message>\n${input}\n</message>`], ROUTE_SCHEMA, {});
      if (routed.blocked) return { kind: 'blocked', ...routed.blocked };
      route = RouteDto.read(routed.output, input);
    }
    // 질문 말고 다른 일(작업·회사 부서·문서·설계 등)은 깊은 일이라 작업 공간 지식을 붙인다. 질문은 깊이를 정한 뒤에.
    this.workspaceKnown = '';
    if (route.mode !== 'question') {
      // 질문이 아닌 일은 파일을 바꿀 수 있어서 이어지던 답 세션을 버린다
      this.answerChain = null;
      this.lastAnswer = null;
      await this.loadWorkspaceKnown();
    }
    if (route.mode === 'task') return this.documents.write(input, conversation, also, started, await this.digestOf(input));
    if (route.mode === 'ops') return this.ops(input, conversation, started);
    if (route.mode === 'publish') return this.publish(input, conversation, started);
    if (route.mode === 'debug') return this.analysis('debugger', '디버깅', route, input, conversation, also, started);
    if (route.mode === 'company') return (route.member === null ? this.hold(input, route) : null) ?? this.desk.company(input, conversation, route, started);
    if (route.mode === 'launch') return this.hold(input, route) ?? this.desk.launch(input, conversation, started);
    if (route.mode === 'ideate') return this.desk.analyze('planner', '기획', input, conversation, started, 'planning');
    if (route.mode === 'risk') return this.analysis('riskchecker', '위험 점검', route, input, conversation, also, started);
    const changesCode = route.mode === 'work' || route.mode === 'feature';
    // 이어 할 대상이 없는 지시어 요청은 팀을 돌리지 않고 바로 되묻는다(호출 0, 기록 없음).
    if ((changesCode || route.mode === 'question') && (await this.lacksPastTarget(input, route, conversation))) return { kind: 'notice', message: PastReference.notice() };
    // 고칠 수 있는 저장소가 함께 넘어오면 저장소별로 나눠 맡고, 읽기 전용 참고뿐이면 이 저장소만 고치며 참고로 넘긴다.
    if (changesCode && also.length > 0 && also.some((a) => a.work !== undefined)) return this.manyRepos(input, conversation, also, await this.knowledgeOf(), await this.othersKnown(also, 'deep'), started);
    const references = changesCode && also.length > 0 ? referenceBlock(await this.othersKnown(also, 'deep')) : null;
    const past = route.refersToPast ? await this.pickPast(route.pastQuery ?? input, route.mode) : null;
    // 기능 요청은 설계 대화부터. 사용자와 주고받을 화면이 없으면(-p) 작업으로 바로 진행한다.
    if (route.mode === 'feature' && past === null && this.canDesign()) return this.designs!.run(input, conversation, started);
    if (changesCode) return this.work(input, conversation, past, null, references);
    const workLog = await this.workLogBlock(input);
    // 체인지로그·커밋을 물으면 rauha 가 모든 저장소의 최근 변경을 먼저 모아 준다(팀원이 레포를 하나씩 뒤지다 빠뜨리지 않게)
    const digest = workLog === '' ? await this.digestOf(input) : null;
    // 스탠드업·여러 저장소 변경 묶음은 rauha가 모은 사실로 쓰므로 가벼운 질문으로 보지 않는다(근거 확인·빠진 항목 마저 하기를 한다)
    const depth = force === 'deep' || workLog !== '' || (digest !== null && digest.repos > 1) ? 'deep' : answerDepthOf(route.depth, input);
    // 아키텍처 질문은 조언의 질이 크게 갈려서 "더 깊게"를 기다리지 않고 처음부터 한 단계 위가 답한다
    const deeper = force === 'deep' || asksArchitecture(input);
    if (depth === 'deep') await this.loadWorkspaceKnown();
    const known = await this.knowledgeFor(depth);
    const asked = this.askAnswerer(input, past, known, conversation, depth, await this.othersKnown(also, depth), workLog !== '' ? workLog : (digest?.block ?? ''), deeper);
    // "더 깊게"는 그 자체가 마저 하기라 빠진 항목 마저 하기를 또 부르지 않는다(실측: opus 두 번에 8%)
    const first = await this.answer(input, asked, started, depth, also, digest?.seen ?? [], force !== 'deep');
    // sonnet 이 깊게 답했어도 "더 깊게"로 한 단계 위(opus)에게 다시 물을 수 있다
    const answered = first.kind === 'answer' && !deeper && this.deps.roles.deeperAnswerer().tier !== this.deps.roles.get('answerer').tier ? { ...first, canGoDeeper: true } : first;
    if (answered.kind === 'answer' && !route.refersToPast) this.answered.set(sameQuestionKey(input), { answer: answered.answer, at: this.deps.now() });
    if (answered.kind === 'answer' && depth === 'deep') this.surveyInBackground();
    return answered;
  }

  // ── 원문 그대로(메인 채팅 기본) ─────────────────────────────

  /**
   * 사용자 말을 고치지 않고 Claude 세션 하나에 보낸다(Claude Code 와 같은 시스템 프롬프트 + rauha 가 얹는 결과 모양·사용자 규칙만).
   * 앞 세션을 이을 수 있으면 새 말만 보내고, 못 이으면 앞 대화 요약과 함께 새로 연다.
   * 아무 일도 하기 전에 오류로 끝났으면(한도·로그인·멈춤이 아니면) 일을 멈추지 않고 새로 한 번 더 부른다.
   */
  private async direct(input: string, conversation: string | null, also: readonly AlsoRepo[], started: number, deeper: boolean): Promise<TurnOutcome> {
    const costBefore = this.costUsd;
    const base = this.deps.roles.get('direct');
    const setting: RoleSetting = deeper ? { ...base, tier: base.tier === 'sonnet' ? 'opus' : 'fable' } : base;
    const chain = this.answerChain;
    const canChain = chain !== null && DirectChain.continues(chain, { now: this.deps.now(), tier: setting.tier }) && !CHAINS_IN_USE.has(chain.id);
    const dirs = also.map((a) => a.root);
    const kits = ToolKits.for('direct', input);
    // 사용자가 꾸린 팀(켠 팀원, 그 설정 그대로)을 Claude 가 넘길 수 있게 붙인다
    const crew = DirectCrew.mates.filter((m) => this.deps.roles.isEnabled(m.role)).map((m) => ({ role: m.role, setting: this.deps.roles.get(m.role) }));
    const now = `<now>${this.deps.nowText()}</now>`;
    const call = (from: string | null): Promise<MemberResult> =>
      this.member('direct', from !== null ? [now, input] : [conversationBlock(conversation), now, input], DIRECT_SCHEMA, {
        setting,
        kits,
        request: input,
        canWrite: () => true,
        crew,
        // 지배인 세션 안의 넘김·읽기·실행을 진행 줄로(시간만 늘고 무엇을 하는지 안 보이지 않게)
        onStep: (step) => (step.role === null ? this.deps.progress.step(step.text) : this.deps.progress.step(step.text, step.role)),
        ...(dirs.length > 0 ? { dirs } : {}),
        ...(from !== null ? { continueFrom: from } : {}),
      });
    const usable = (r: MemberResult): boolean => (r.output !== null && r.output !== undefined) || r.blocked != null;
    let result: MemberResult | null = null;
    let continued = false;
    if (canChain) {
      CHAINS_IN_USE.add(chain.id);
      try {
        result = await call(chain.id);
      } finally {
        CHAINS_IN_USE.delete(chain.id);
      }
      continued = usable(result);
    }
    if (result === null || !continued) result = await call(null);
    // 아무것도 하기 전에 오류로 끝났으면 한 번 더(실측: "invalid buffer size" 한 번에 일 전체가 멈췄다). 일하다 멈춘 것은 다시 하지 않는다(고친 것을 또 고치지 않게)
    if (!usable(result) && result.usage.turns === 0) result = await call(null);
    if (result.blocked != null) return { kind: 'blocked', ...result.blocked };
    const answer = DirectAnswerDto.read(result.output) ?? stoppedMember(result)?.report(result.partial ?? null) ?? `끝까지 하지 못했어요${result.error !== null ? `: ${result.error.split('\n')[0]!.slice(0, 200)}` : ''}`;
    if (result.sessionId !== undefined) this.answerChain = DirectChain.after(continued ? chain : null, { id: result.sessionId, tier: setting.tier, at: this.deps.now(), context: contextSize(result), continued });
    this.lastAnswer = null;
    await this.deps.memory.save(WorkMemory.fromAnswer({ id: this.deps.newId(), at: this.at(), question: input, answer, citedFiles: [], basis: null }));
    this.turns.push({ input, result: `답: ${answer.slice(0, KEPT_RESULT_CHARS)}` });
    const by = DirectAnswerDto.answeredBy(result.output);
    return { kind: 'answer', answer, checked: [], costUsd: this.costUsd - costBefore, durationMs: this.deps.now() - started, basis: null, canGoDeeper: !deeper && setting.tier !== 'fable', ...toolsPart(result.usage.tools), ...(by !== null ? { answeredBy: by } : {}) };
  }

  clear(): void {
    this.answerChain = null;
    this.lastAnswer = null;
    this.turns = [];
    this.answered.clear();
  }

  /** 작업의 결정에서 쓰인 패턴을 학습 노트에 모은다. 새 호출은 없고, 저장에 실패해도 작업 결과는 그대로 보인다. */
  private async learn(outcome: RunOutcome): Promise<void> {
    const decisions = outcome.explanation?.decisions ?? [];
    if (this.deps.learning === undefined || decisions.length === 0) return;
    const notes = LearningBook.notesFrom(decisions.map((d) => ({ what: d.what, why: d.why })), this.at());
    if (notes.length === 0) return;
    try {
      await this.deps.learning.save((await this.deps.learning.load()).add(notes));
    } catch {
      // 노트는 복습을 돕는 참고라서, 남기지 못해도 작업 결과는 그대로 보인다.
    }
  }

  /** /learn: 모인 학습 노트 */
  async learningNotes(): Promise<LearningBook> {
    return (await this.deps.learning?.load()) ?? LearningBook.empty();
  }

  /** /company: 회사가 이미 정한 것(부서별 가장 최근 결과의 요약) */
  async companyEntries(): Promise<readonly CompanyEntry[]> {
    return (await this.deps.company?.load())?.entries ?? [];
  }

  status(): { turns: number; carriedFiles: number; lastTitle: string | null } {
    return { turns: this.turns.length, carriedFiles: this.carried.size, lastTitle: this.lastTitle };
  }

  usage(): { costUsd: number; calls: Readonly<Record<ModelTier, number>> } {
    return { costUsd: this.costUsd, calls: { ...this.calls } };
  }

  // ── 작업 ──────────────────────────────────────────────────

  private async work(input: string, conversation: string | null, past: Recall | null, design: string | null = null, references: string | null = null): Promise<TurnOutcome> {
    const outcome = await this.deps.newLoop(new Map(this.carried)).run(input, { conversation, pastWork: past === null ? null : recallBlock([past], MEMORY_CHARS), design, references });
    this.costUsd += outcome.costUsd;
    for (const tier of Object.keys(this.calls) as ModelTier[]) this.calls[tier] += outcome.usage[tier].calls;

    // 세션 중 바뀐 파일만 이어 일할 대상으로 남긴다(사용자가 원래 바꿔 둔 파일은 넣지 않는다).
    const touched = new Set([...this.carried.keys(), ...outcome.changedInRun.map((c) => c.path)]);
    this.carried = new Map([...touched].filter((p) => outcome.snapshotAfter.has(p)).map((p) => [p, outcome.snapshotAfter.get(p)!]));

    await this.deps.memory.save(workMemoryFrom(outcome, { id: this.deps.newId(), at: this.at(), request: input, extendsWork: past?.work.id ?? null }));
    await this.learn(outcome);
    this.answered.clear();
    this.lastTitle = outcome.title;
    this.turns.push({ input, result: `작업 "${outcome.title}" ${outcome.status === 'complete' ? '완료' : `멈춤(${outcome.stopReason}${outcome.guide.stopMessage() === null ? '' : `: ${outcome.guide.stopMessage()}`})`}, 바뀐 파일 ${outcome.changedInRun.map((c) => c.path).join(', ') || '없음'}` });
    return { kind: 'work', outcome };
  }

  /** 이 저장소의 파일 읽기(다른 저장소 세션이 근거 확인에 빌려 쓴다). 비밀 파일·저장소 밖·없는 파일은 null. */
  readFile(path: string): Promise<string | null> {
    return this.deps.workspace.readFile(path);
  }

  /** 여러 저장소를 함께 고칠 때 다른 저장소의 세션이 이 저장소 몫의 작업을 맡긴다. block: 저장소 사이 약속 */
  workIn(request: string, block: string): Promise<TurnOutcome> {
    return this.work(request, null, null, block);
  }

  /** 여러 저장소 작업: 이 세션과 함께 고를 저장소들의 세션을 모아 나누기 → 순서대로 작업 → 약속 검사. */
  private async manyRepos(input: string, conversation: string | null, also: readonly AlsoRepo[], known: Known | null, others: readonly AlsoKnown[], started: number): Promise<TurnOutcome> {
    const self = this.deps.folder?.repos.find((r) => r.name === this.deps.repoName);
    if (self === undefined || also.some((a) => a.work === undefined)) return { kind: 'notice', message: MANY_REPO_WORK };
    const runners: RepoRunner[] = [
      { name: self.name, root: self.root, work: (request, block) => this.workIn(request, block) },
      ...also.map((a) => ({ name: a.name, root: a.root, work: a.work! })),
    ];
    const blocks = [known?.block ?? '', ...others.map((o) => o.known?.block ?? '')].filter((b) => b !== '');
    const outcome = await this.repos.run(input, conversation, runners, blocks, started);
    this.turns.push({ input, result: outcome.kind === 'repos' ? `여러 저장소 작업: ${outcome.repos.map((r) => `${r.repo} ${r.status}`).join(', ')}` : outcome.kind });
    return outcome;
  }

  // ── 분석 흐름 ─────────────────────────────────────────────

  /**
   * 원인·위험 분석. 분석 흐름이 켜져 있고 요청이 분석·조사·비교를 청한 말이면 단계별 흐름(조사 → 방향 비교 → 설계·계획)을 탄다.
   * 아니면 지금처럼 팀원 한 번 호출이다. 사용자가 계획을 승인하면 그 계획이 그대로 작업 루프의 설계 블록이 된다.
   */
  private async analysis(role: 'debugger' | 'riskchecker', label: string, route: Route, input: string, conversation: string | null, also: readonly AlsoRepo[], started: number): Promise<TurnOutcome> {
    const analyst = this.deps.analyst;
    const trace = role === 'debugger' ? await this.traceBlock(input) : '';
    if (analyst === undefined || !AnalysisReach.requested(input)) return this.desk.analyze(role, label, input, conversation, started, null, trace);
    const known = await this.knowledgeFor('light');
    const recalls = await this.deps.memory.search(input, CANDIDATES);
    const memory = recallBlock(recalls, MEMORY_CHARS);
    const result = await analyst.run({
      request: input,
      role,
      reach: route.reach,
      routedFeature: false,
      repos: 1 + also.length,
      repo: this.deps.repoName ?? '이 저장소',
      // 저장소 지식 자리에 에러 글이 가리키는 저장소 파일·최근 커밋을 넣는다(없으면 null)
      knowledge: trace === '' ? null : trace,
      memory: memory !== '' ? `<memory>\n기억된 지난 작업과 그때의 결정입니다.\n${memory}\n</memory>` : null,
      conversation,
      workspace: this.workspaceBlock(),
      basis: known?.basis ?? null,
      readDirs: also.map((a) => a.root),
    });
    for (const c of result.cost) {
      this.costUsd += c.costUsd;
      this.calls[c.tier] += c.calls;
    }
    await this.carryDocument(result.path);
    await this.deps.memory.save(WorkMemory.fromAnswer({ id: this.deps.newId(), at: this.at(), question: input, answer: result.summary, citedFiles: result.run.investigation?.evidencePaths() ?? [], basis: known?.basis ?? null }));
    // 요약이 길어 잘려도 쓴 문서 경로는 남긴다("아까 그 분석 문서").
    const kept = result.summary.slice(0, KEPT_RESULT_CHARS);
    this.turns.push({ input, result: `분석: ${kept}${result.path === null || kept.includes(result.path) ? '' : `\n문서: ${result.path}`}` });
    const worked = result.brief === null ? null : await this.work(result.brief.request, null, null, result.brief.block);
    const choice = result.run.choice;
    return {
      kind: 'analysis',
      title: input.slice(0, 60),
      path: result.path,
      summary: result.summary,
      stopped: result.run.stopped !== null,
      choice: choice === null ? null : { recommended: choice.recommended, chosen: choice.chosen, reason: choice.reason, diverged: choice.divergedFromAi() },
      implemented: worked?.kind === 'work' ? worked.outcome : null,
      durationMs: this.deps.now() - started,
    };
  }

  /**
   * 사용자 말(이번 말 + 앞 대화에서 사용자가 한 말)에서 할 일을 뽑아 할 일 탭에 넣는다. 팀원 한 번(가벼운 설정).
   * 근거로 든 말이 사용자 말에 없는 항목은 버린다(지어낸 할 일이 들어가지 않게).
   */
  private async todos(input: string, conversation: string | null, started: number): Promise<TurnOutcome> {
    const said = [input, ...this.turns.map((t) => t.input)];
    // 파일·폴더를 가리키면("docs 의 todo 파일 찾아서 넣어줘") 팀원이 파일을 찾아 읽고 그 안의 할 일을 뽑는다
    const fromFiles = TodoAsk.fromFiles(input);
    const folders = [...new Set([this.deps.workRoot, this.deps.folder?.root, this.deps.workspaceRoot].filter((p): p is string => p !== undefined))];
    const task = fromFiles
      ? `<task>사용자가 파일·폴더에 적힌 할 일을 rauha 할 일 탭에 넣어 달라고 합니다. <request>가 가리키는 파일을 Glob·Grep 으로 찾아 열고(작업 폴더와 <folders> 아래에서, 이름에 todo·할일·task 가 들어간 .md·.txt 와 그 안의 체크박스·목록), 아직 안 끝난 할 일만 뽑으세요. 끝난 것(- [x], 완료 표시)은 넣지 않습니다. 파일을 찾지 못했으면 items 를 비우세요. 파일에 없는 할 일을 지어내지 마세요. quote 에는 근거가 된 파일의 줄을 한 글자도 바꾸지 않고 옮기고, source 에는 그 파일의 절대 경로를 적으세요. 사용자가 말로 직접 덧붙인 할 일이 있으면 source 를 null 로 두고 quote 에 그 말을 옮기세요.</task>`
      : '<task>사용자가 할 일을 정리해 달라고 합니다. 파일을 열지 말고, <request>와 <conversation>에서 사용자가 직접 말한 할 일·해야 할 일·약속만 뽑으세요. 팀(rauha)이 한 결과나 제안은 사용자가 하겠다고 말하지 않았으면 넣지 않습니다. 사용자가 말하지 않은 할 일을 지어내지 마세요. quote 에는 근거가 된 사용자 말을 그대로 옮기고 source 는 null 로 두세요.</task>';
    const result = await this.member(
      'answerer',
      [
        conversationBlock(conversation),
        `<today>${this.deps.today()}</today>`,
        `<now>${this.deps.nowText()}</now>`,
        fromFiles && folders.length > 0 ? `<folders>\n${folders.join('\n')}\n</folders>` : '',
        `<request>\n${input}\n</request>`,
        task,
      ],
      TODO_SCHEMA,
      fromFiles ? { kits: [], dirs: folders.filter((f) => f !== this.deps.workRoot) } : { setting: this.deps.roles.lightAnswerer(), kits: [] },
    );
    if (result.blocked) return { kind: 'blocked', ...result.blocked };
    const raw = TodoItemsDto.read(result.output);
    // 파일에서 뽑은 항목은 rauha 가 그 파일을 다시 읽어 근거 줄이 정말 있는지 본다
    const files = new Map(await Promise.all(TodoAsk.sources(raw).map(async (path) => [path, await this.readTodoFile(path)] as const)));
    const kept = TodoAsk.keep(raw, said, files);
    const open = await (this.deps.openTodos?.() ?? Promise.resolve([])).catch(() => [] as readonly string[]);
    const fresh = TodoAsk.fresh(kept, open);
    // 할 일마다 카드를 따로 만들지 않고 카드 하나에 체크리스트로 묶는다
    const card = fresh.items.length > 0 ? TodoAsk.card(fresh.items, input, this.deps.today()) : null;
    const saved = card === null ? true : await this.deps.addTodos!(card).then(() => true, () => false);
    const answer = !saved ? '할 일 탭에 넣지 못했어요. 작업 폴더를 고른 뒤 다시 말씀해 주세요.' : TodoAsk.report(fresh.items, raw.length - kept.length, fresh.skipped, card);
    this.turns.push({ input, result: answer.slice(0, KEPT_RESULT_CHARS) });
    return { kind: 'answer', answer, checked: [], costUsd: result.usage.costUsd, durationMs: this.deps.now() - started, basis: null };
  }

  /** 할 일의 근거 파일을 다시 읽는다: 작업 공간 읽기가 있으면 그것, 없으면 이 저장소 파일 */
  private async readTodoFile(path: string): Promise<string | null> {
    const wide = await this.deps.readWorkspaceFile?.(path).catch(() => null);
    return wide ?? (await this.deps.workspace.readFile(path).catch(() => null));
  }

  /**
   * 체인지로그·커밋·변경 내역을 묻는 요청이면 rauha 가 모든 저장소에서 git·파일로 모은 최근 변경 묶음(모델 호출 없음).
   * seen: 묶음으로 이미 본 곳(요청 항목 표의 "안 본 곳"에서 뺀다). 스탠드업이거나 모으지 못하면 null.
   */
  private async digestOf(input: string): Promise<{ block: string; seen: string[]; repos: number } | null> {
    if (this.deps.repoDigest === undefined || !RepoDigest.asks(input) || Standup.asks(input)) return null;
    try {
      const repos = await this.deps.repoDigest();
      if (repos.length === 0) return null;
      this.deps.progress.step(`저장소 ${repos.length}개의 커밋·CHANGELOG 를 먼저 모았어요`, 'answerer');
      return { block: RepoDigest.block(repos), seen: RepoDigest.seen(repos), repos: repos.length };
    } catch {
      return null;
    }
  }

  /** 스탠드업·퇴근 정리 요청이면 rauha가 git 으로 모은 내 커밋 묶음. 아니거나 모으지 못하면 빈 글. */
  private async workLogBlock(input: string): Promise<string> {
    if (this.deps.workLog === undefined || !Standup.asks(input)) return '';
    const since = Standup.since(this.deps.today());
    let git: string;
    try {
      git = Standup.block(since, await this.deps.workLog(since));
    } catch {
      return '';
    }
    const day = await (this.deps.dayLog?.(since) ?? Promise.resolve('')).catch(() => '');
    return day === '' ? git : `${git}\n\n${day}`;
  }

  /**
   * 붙여 넣은 에러 글의 스택 프레임 중 이 저장소 파일·줄과 그 파일의 최근 커밋(모델 호출 없음).
   * 디버깅 팀원이 파일을 찾는 턴을 아끼고, "배포 뒤 갑자기"의 후보 커밋을 바로 본다. 프레임이 없거나 읽다 실패하면 빈 글.
   */
  private async traceBlock(input: string): Promise<string> {
    try {
      const files = (await this.deps.workspace.listFiles?.()) ?? [];
      const hits = StackTrace.hits(input, files);
      if (hits.length === 0) return '';
      const commitsOf = new Map<string, Promise<string[]>>();
      const lines = await Promise.all(
        hits.map(async (h) => {
          if (!commitsOf.has(h.path)) commitsOf.set(h.path, this.deps.workspace.recentCommits?.(h.path, TRACE_COMMITS).catch(() => []) ?? Promise.resolve([]));
          const commits = await commitsOf.get(h.path)!;
          return `- ${h.path}:${h.line}${commits.length > 0 ? `\n  최근 커밋: ${commits.join(' | ')}` : ''}`;
        }),
      );
      return `<trace_hits>\n에러 글의 스택 프레임 중 이 저장소에 있는 파일입니다(rauha가 찾음, 위가 에러에 가장 가까움). 이 줄부터 여세요. 최근 커밋은 원인 후보일 뿐 근거가 아닙니다.\n${lines.join('\n')}\n</trace_hits>`;
    } catch {
      return '';
    }
  }

  /** 방금 쓴 분석 문서를 세션이 남긴 파일로 등록한다(작업 루프가 "커밋 안 한 모르는 파일"이라며 거절하지 않게). */
  private async carryDocument(path: string | null): Promise<void> {
    const snapshot = this.deps.workspace.snapshot;
    if (path === null || snapshot === undefined) return;
    try {
      const value = (await snapshot.call(this.deps.workspace)).files.get(path);
      if (value !== undefined) this.carried.set(path, value);
    } catch {
      // 못 읽으면 등록하지 않는다. 구현은 "커밋 안 한 변경이 있다"는 안내로 멈출 수 있다.
    }
  }

  /** 문서 팀원이 보고한 파일 중 작업 폴더에 실제로 있는 것을 세션이 남긴 파일로 등록한다. 작업 폴더 밖(다른 레포)에 쓴 파일은 등록하지 않는다. */
  private async carryWritten(files: readonly string[]): Promise<void> {
    const snapshot = this.deps.workspace.snapshot;
    if (snapshot === undefined || files.length === 0) return;
    const root = this.deps.workRoot ?? null;
    const inside = files.flatMap((f) => {
      const rel = RepoPaths.relativeIn(root, f);
      return rel === null ? [] : [rel];
    });
    if (inside.length === 0) return;
    try {
      const present = (await snapshot.call(this.deps.workspace)).files;
      for (const path of inside) {
        const value = present.get(path);
        if (value !== undefined) this.carried.set(path, value);
      }
    } catch {
      // 못 읽으면 등록하지 않는다. 다음 코드 작업은 "커밋 안 한 변경이 있다"는 안내로 멈출 수 있다.
    }
  }

  // ── 설계 대화 ─────────────────────────────────────────────

  private canDesign(): boolean {
    return this.designs !== null && this.deps.user.interactive && typeof this.deps.user.discuss === 'function';
  }

  // ── 운영 요청 ─────────────────────────────────────────────

  /**
   * aws·terraform·kubectl 같은 명령으로 클라우드·인프라를 조회하거나 바꾸는 요청. 코드 작업이 아니라 TDD 루프를 돌리지 않는다.
   * 운영 팀원이 명령을 직접 실행하고, 위험한 명령은 도구 검사가 사용자에게 묻는다. 자격 증명 설정(aws configure)은 하지 않는다.
   */
  private async ops(input: string, conversation: string | null, started: number): Promise<TurnOutcome> {
    const costBefore = this.costUsd;
    const result = await this.member('operator', [conversationBlock(conversation), `<today>${this.deps.today()}</today>`, `<request>\n${input}\n</request>`], OPS_SCHEMA, { request: input });
    if (result.blocked) return { kind: 'blocked', ...result.blocked };
    // 인프라가 바뀌었을 수 있어 앞의 같은 질문 답은 더 쓰지 않는다.
    this.answered.clear();
    const answer = stoppedMember(result)?.report(result.partial ?? null) ?? OpsReportDto.read(result.output).toAnswer();
    return this.settle('운영', input, answer, answer, started, costBefore, [], result.usage.tools);
  }

  // ── git 일(커밋·push·PR) ────────────────────────────────

  /**
   * 코드는 바꾸지 않고 커밋·push·PR만 하라는 요청. 테스트·구현 팀원 없이 git 팀원 한 명이 한다.
   * 원문 요청을 함께 넘겨 도구 검사가 시킨 git 일은 묻지 않게 한다(시키지 않은 것과 강제 push는 묻는다).
   */
  private async publish(input: string, conversation: string | null, started: number): Promise<TurnOutcome> {
    const costBefore = this.costUsd;
    const result = await this.member('publisher', [conversationBlock(conversation), `<today>${this.deps.today()}</today>`, `<request>\n${input}\n</request>`], PUBLISH_SCHEMA, { request: input });
    if (result.blocked) return { kind: 'blocked', ...result.blocked };
    const answer = stoppedMember(result)?.report(result.partial ?? null) ?? PublishReportDto.read(result.output).toAnswer();
    return this.settle('커밋·PR', input, answer, answer, started, costBefore, [], result.usage.tools);
  }

  // ── 회사 부서(CompanyDesk)·문서(DocumentDesk)가 쓰는 것 ───────────────────────

  /** 결과를 기억과 앞 대화에 남기고 답으로 돌려준다. label: 다음 대화의 말머리 */
  private async settle(label: string, input: string, answer: string, remembered: string, started: number, costBefore: number, cited: readonly string[] = [], tools?: readonly ToolCount[]): Promise<TurnOutcome> {
    await this.deps.memory.save(WorkMemory.fromAnswer({ id: this.deps.newId(), at: this.at(), question: input, answer, citedFiles: [...cited], basis: null }));
    this.turns.push({ input, result: `${label}: ${remembered.slice(0, KEPT_RESULT_CHARS)}` });
    return { kind: 'answer', answer, checked: [], costUsd: this.costUsd - costBefore, durationMs: this.deps.now() - started, basis: null, ...toolsPart(tools) };
  }

  /** 방금 한 질문을 그대로 다시 하면 앞 답(호출 없이). 코드를 바꾼 뒤이거나 오래됐으면 null. */
  private repeated(input: string): string | null {
    const hit = this.answered.get(sameQuestionKey(input));
    if (hit === undefined || this.deps.now() - hit.at > REPEAT_WINDOW_MS) return null;
    return `(방금 같은 질문에 한 답이에요. 새로 알아보려면 조금 다르게 물어봐 주세요.)\n\n${hit.answer}`;
  }

  /** 한도가 위험하면 호출이 많은 일을 미루고 안내한다. 미룬 요청은 대화에 남기고 "그래도 진행"으로 되살린다. */
  private hold(input: string, route: Route): TurnOutcome | null {
    const notice = this.desk.holdNotice();
    if (notice === null) return null;
    this.held = { input, route };
    this.turns.push({ input, result: '세션 한도가 빠듯해 미뤄 둠("그래도 진행"이라고 하면 함)' });
    return notice;
  }

  /** 미뤄 둔 요청을 한도 검사 없이 한다. */
  private rerun(held: HeldRequest, conversation: string | null, started: number): Promise<TurnOutcome> {
    return held.route.mode === 'launch' ? this.desk.launch(held.input, conversation, started) : this.desk.company(held.input, conversation, held.route, started);
  }

  /**
   * 여러 저장소 작업 공간에서 rauha를 띄운 폴더와 저장소 목록.
   * 저장소가 하나뿐이면 이 세션이 그 하나만 읽을 수 있다는 안내(옆 레포 이름을 들으면 "없다"고 잘못 답하지 않게).
   */
  private workspaceBlock(): string {
    const folder = this.deps.folder;
    if (folder === undefined || folder.repos.length < 2) return `<single_repo name="${this.deps.repoName ?? 'this repository'}">
${SINGLE_REPO_NOTE}
</single_repo>`;
    const listing = `<workspace root="${folder.root}">\n이 폴더 아래의 저장소 ${folder.repos.length}개: ${folder.repos.map((r) => r.name).join(', ')}\n</workspace>`;
    return this.workspaceKnown === '' ? listing : `${listing}\n\n${this.workspaceKnown}`;
  }

  /** 커밋 안 한 파일 → 내용 해시(앞 답 때의 모습). 못 읽거나 너무 많으면 undefined(그때는 바뀐 파일을 알려 주지 못한다) */
  private async dirtyFiles(): Promise<readonly (readonly [string, string])[] | undefined> {
    try {
      const snap = await this.deps.workspace.snapshot?.();
      if (snap === undefined || snap.files.size > CHAIN_FILES_MAX) return undefined;
      return [...snap.files].sort(([a], [b]) => a.localeCompare(b));
    } catch {
      return undefined;
    }
  }

  /** 앞 답 뒤에 내용이 바뀌었거나 생기거나 사라진 파일(커밋 안 한 것 기준). 앞 모습을 모르면 빈 목록 */
  private async changedSince(before: readonly (readonly [string, string])[] | undefined): Promise<string[]> {
    if (before === undefined) return [];
    const now = await this.dirtyFiles();
    if (now === undefined) return [];
    const a = new Map(before);
    const b = new Map(now);
    return [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p) !== b.get(p)).sort();
  }

  /** 깊은 일 직전에 작업 공간 저장소들의 저장해 둔 지식을 읽어 둔다(파일만, 모델 호출 없음). 가벼운 일에는 비워 둔다. */
  private async loadWorkspaceKnown(): Promise<void> {
    this.workspaceKnown = '';
    const folder = this.deps.folder;
    if (folder === undefined || folder.repos.length < 2 || this.deps.workspaceKnowledge === undefined) return;
    let items: readonly WorkspaceKnown[];
    try {
      items = await this.deps.workspaceKnowledge();
    } catch {
      return;
    }
    const known: string[] = [];
    let left = WORKSPACE_KNOWLEDGE_CHARS;
    for (const item of items) {
      if (item.block === null || item.block.length > left) continue;
      known.push(item.block);
      left -= item.block.length;
    }
    const missing = items.filter((i) => i.block === null || !known.includes(i.block)).map((i) => `- ${i.name}: ${i.block === null ? '아직 파악하지 않음' : '길어서 뺌'}`);
    if (known.length === 0 && missing.length === 0) return;
    this.workspaceKnown = [
      '<workspace_knowledge>',
      'rauha 가 전에 읽고 저장해 둔 작업 공간 저장소들의 지식(파일 지도·스택·영역 메모)입니다. 여기 있는 내용은 다시 열지 말고, 빠졌거나 확인이 꼭 필요한 파일만 여세요.',
      ...known,
      ...(missing.length > 0 ? ['저장된 지식이 없는 저장소(필요하면 직접 여세요):', ...missing] : []),
      '</workspace_knowledge>',
    ].join('\n');
  }

  // ── 질문 ──────────────────────────────────────────────────

  /** 답변 팀원 호출만. 답을 기억에 남기는 일은 이 답을 쓰기로 정한 뒤 answer()가 한다. */
  private async askAnswerer(
    input: string,
    past: Recall | null,
    known: Known | null,
    conversation: string | null,
    depth: 'light' | 'deep',
    others: readonly AlsoKnown[] = [],
    extra = '',
    /** 사용자가 "더 깊게"로 다시 물었는지. 그때만 한 단계 위 모델로 답한다. */
    deeper = false,
  ): Promise<Asked> {
    const recalls = past !== null ? [past] : await this.deps.memory.search(input, CANDIDATES);
    const block = recallBlock(recalls, MEMORY_CHARS);
    const parts = [
      known?.block ?? '',
      ...others.map((o) => o.known?.block ?? `<repo name="${o.name}" root="${o.root}"/>`),
      this.workspaceBlock(),
      conversationBlock(conversation),
      `<today>${this.deps.today()}</today>`,
      `<now>${this.deps.nowText()}</now>`,
      block !== '' ? `<memory>\n기억된 지난 작업과 그때의 결정입니다.\n${block}\n</memory>` : '',
      extra,
      `<question>\n${input}\n</question>`,
    ];
    const setting = depth === 'light' ? this.deps.roles.lightAnswerer() : deeper ? this.deps.roles.deeperAnswerer() : this.deps.roles.get('answerer');
    const send = (more: readonly string[], from?: string, note: string = CONTINUE_NOTE): Promise<MemberResult> => this.member(
      'answerer',
      from !== undefined ? [...more, note] : [...parts, ...more],
      ANSWER_SCHEMA,
      // 여러 저장소를 함께 묻는 질문에는 작업 공간 폴더도 열어 준다("상위 폴더를 스캔해줘").
      // light는 도구 묶음(브라우저·AWS 설명이 수천 자)을 붙이지 않는다.
      { ...(depth === 'light' || deeper ? { setting } : {}), kits: depth === 'light' ? [] : ToolKits.for('answerer', input), ...(depth !== 'light' && ToolKits.for('answerer', input).includes('connectors') ? { request: input } : {}), dirs: [...others.map((o) => o.root), ...(this.deps.folder !== undefined && this.deps.folder.repos.length > 1 ? [this.deps.folder.root] : [])], ...(from !== undefined ? { continueFrom: from } : {}) },
    );
    // 같은 채팅에서 이어지는 깊은 질문은 앞 답의 세션을 잇는다: 앞에서 읽은 파일·지식·대화가 그 세션에 남아 있어 새 질문만 보낸다.
    // 등급이 같고, 사이에 다른 일이 없었고(파일이 바뀌었을 수 있다), 30분 안이고, 네 번까지만(대화가 너무 길어지지 않게).
    const chain = this.answerChain;
    // "더 깊게"로 같은 질문을 다시 물으면 바로 앞 답 세션(가벼운 답이어도)을 이어 한 단계 위가 빠진 것만 더 본다
    // 앞 대화가 너무 크면 잇지 않는다: 큰 대화를 통째로 이어받으면 오히려 비싸다(2026-11-22 실측: opus 가 큰 대화를 이은 "더 깊게" 한 번에 8%)
    const redo = deeper && this.lastAnswer !== null && this.lastAnswer.key === sameQuestionKey(input) && (this.lastAnswer.context ?? 0) <= DEEPER_CONTEXT_MAX && !CHAINS_IN_USE.has(this.lastAnswer.id) ? this.lastAnswer : null;
    const canChain = redo === null && depth === 'deep' && chain !== null && chain.tier === setting.tier && chain.count < CHAIN_MAX && (chain.context ?? 0) <= CHAIN_CONTEXT_MAX && this.deps.now() - chain.at < CHAIN_MS && others.length === 0 && extra === '' && past === null && !CHAINS_IN_USE.has(chain.id);
    const from = redo?.id ?? (canChain ? chain!.id : null);
    let chained: MemberResult | null = null;
    if (from !== null) {
      CHAINS_IN_USE.add(from);
      try {
        // 앞 답 뒤에 바뀐 파일(사용자가 편집기에서 고친 것 등)은 다시 열어 보게 한다: 대화에 남은 예전 내용으로 답하지 않게
        const changed = canChain ? await this.changedSince(chain!.files) : [];
        const changedBlock = changed.length > 0 ? `<changed_since>\n앞 답 뒤에 바뀐 파일입니다. 이 파일은 대화에 남은 내용을 믿지 말고 다시 열어 지금 내용을 확인하세요.\n${changed.map((p) => `- ${p}`).join('\n')}\n</changed_since>` : '';
        chained = await send([`<today>${this.deps.today()}</today>`, `<now>${this.deps.nowText()}</now>`, block !== '' ? `<memory>\n기억된 지난 작업과 그때의 결정입니다.\n${block}\n</memory>` : '', changedBlock, `<question>\n${input}\n</question>`], from, redo !== null ? DEEPER_NOTE : CHAIN_NOTE);
      } finally {
        CHAINS_IN_USE.delete(from);
      }
    }
    const kept = chained !== null && (chained.output !== null || chained.blocked) ? chained : null;
    const result = kept ?? (await send([]));
    // 이 답의 맥락 크기: 다음에 이을지 정할 때 쓴다(이은 호출은 앞 대화까지 다시 읽어 그만큼 커진다)
    // 누적 토큰(SDK 는 이은 세션의 앞 몫까지 더해 준다)이 아니라 마지막 턴의 맥락 크기로 잰다
    const context = contextSize(result);
    if (depth === 'deep') {
      const files = result.sessionId !== undefined && result.output !== null ? await this.dirtyFiles() : undefined;
      this.answerChain = result.sessionId !== undefined && result.output !== null ? { id: result.sessionId, tier: setting.tier, at: this.deps.now(), count: kept !== null && redo === null ? chain!.count + 1 : 0, context, ...(files !== undefined ? { files } : {}) } : null;
    }
    this.lastAnswer = result.sessionId !== undefined && result.output !== null ? { id: result.sessionId, key: sameQuestionKey(input), context } : null;
    // 빠진 항목 마저 하기는 같은 세션을 이어서 새 말만 보낸다(읽은 파일을 다시 읽지 않게). 이어 하기가 안 되면 처음처럼 모두 보낸다.
    let last = result.sessionId;
    const call = async (more: readonly string[]): Promise<MemberResult> => {
      if (last !== undefined) {
        const continued = await send(more, last);
        if (continued.output !== null || continued.blocked) {
          last = continued.sessionId ?? last;
          return continued;
        }
      }
      const fresh = await send(more);
      last = fresh.sessionId ?? last;
      return fresh;
    };
    const basis =
      others.length === 0
        ? (known?.basis ?? null)
        : [`${this.deps.repoName ?? '이 저장소'}: ${known?.basis ?? '기준 모름'}`, ...others.map((o) => `${o.name}: ${o.known?.basis ?? '기준 모름'}`)].join(', ');
    return { result, recalls, basis, again: call };
  }

  /**
   * 질문 깊이에 맞게 읽는 저장소 지식. light는 저장된 것만(없으면 읽지 않고 지식 없이 답한다).
   * deep은 저장된 것이 있으면 그것을(낡은 영역 조사는 답한 뒤 배경에서), `stored`가 없는 옛 구현이면 `current`로 읽는다.
   */
  private async knowledgeFor(depth: 'light' | 'deep', port: KnowledgePort | null | undefined = this.deps.knowledge): Promise<Known | null> {
    if (port?.stored === undefined) return depth === 'light' ? null : this.knowledgeOf(port);
    try {
      const known = await port.stored();
      return known === null ? null : { block: known.block, basis: known.basis.label() };
    } catch {
      return null;
    }
  }

  private async othersKnown(also: readonly AlsoRepo[], depth: 'light' | 'deep'): Promise<AlsoKnown[]> {
    return Promise.all(also.map(async (r): Promise<AlsoKnown> => ({ name: r.name, root: r.root, known: depth === 'light' || also.length > ALSO_KNOWLEDGE_MAX ? null : await this.knowledgeFor('deep', r.knowledge) })));
  }

  /**
   * 답을 돌려준 뒤 저장소 조사를 배경에서 한다(light 답 뒤에는 부르지 않는다).
   * 지식이 답이 연 파일만 조사할 수 있으면 지도는 모델 없이 맞추고, 그 답이 연 파일·인용한 파일의 영역 중 메모가 없는 곳만 맡긴다.
   * 앱은 일마다 세션을 새로 만들어서 "세션에서 한 번"이 "일마다 한 번"이 되어 저장소 전체를 거듭 훑었다(2026-11-22 실측: 깊은 질문 8%).
   */
  private surveyInBackground(): void {
    const port = this.deps.knowledge;
    if (port?.stored === undefined) return;
    if (port.surveyFor !== undefined) {
      const opened = this.lastOpened;
      void (async () => {
        await port.refreshMap?.();
        if (opened.length > 0) await port.surveyFor!(opened);
      })().catch(() => undefined);
      return;
    }
    if (this.surveyed) return;
    this.surveyed = true;
    void this.knowledgeOf();
  }

  /** 작업 폴더 기준 상대 경로로(팀원 도구는 절대 경로로 남기기도 한다). 작업 폴더 밖이면 뺀다 */
  private relativePaths(paths: readonly string[]): string[] {
    const root = (this.deps.workRoot ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const out = new Set<string>();
    for (const raw of paths) {
      const p = raw.replace(/\\/g, '/');
      if (/^([a-z]:)?\//i.test(p)) {
        if (root !== '' && p.toLowerCase().startsWith(`${root}/`)) out.add(p.slice(root.length + 1));
      } else out.add(p.replace(/^\.\//, ''));
    }
    return [...out];
  }

  /** 저장소 지식. 없거나(git 아님) 읽다 실패하면 null — 그때는 지식 없이 답한다. */
  private async knowledgeOf(port: KnowledgePort | null | undefined = this.deps.knowledge): Promise<Known | null> {
    try {
      const known = (await port?.current()) ?? null;
      return known === null ? null : { block: known.block, basis: known.basis.label() };
    } catch {
      return null;
    }
  }

  /** seen: rauha 가 팀원 대신 이미 본 곳(저장소 변경 묶음). 요청 항목 표에서 연 곳으로 친다. */
  private async answer(input: string, asked: Promise<Asked>, started: number, depth: 'light' | 'deep', also: readonly AlsoRepo[] = [], seen: readonly string[] = [], followUps = true): Promise<TurnOutcome> {
    const first = await asked;
    const { recalls, basis } = first;
    if (first.result.blocked) return { kind: 'blocked', ...first.result.blocked };
    const { result, coverage, extraCostUsd } = await this.finishAsks(first, followUps ? depth : 'light', seen);
    if (result.blocked) return { kind: 'blocked', ...result.blocked };
    const dto = this.tryRead(() => AnswerDto.from(result.output));
    const claims = dto?.claims() ?? [];
    const files = new Map(await Promise.all(citedPaths(claims).map(async (path) => [path, await this.readCited(path, also)] as const)));
    // 이 답이 연 파일·인용한 파일: 답한 뒤 그 영역만 조사한다
    this.lastOpened = this.relativePaths([...(result.opened ?? []), ...citedPaths(claims)]);
    const checked = FactCheck.of(claims, {
      files,
      passedTests: [],
      fetched: new Map(result.fetched.map((p) => [normalizeUrl(p.url), p.body])),
      userStatements: [],
      records: recalls.flatMap((r) => r.neighbors.filter((n) => n.kind === 'decision' || n.kind === 'assumption').map((n) => n.text)),
    }).all();
    const stop = dto === null ? stoppedMember(result) : null;
    // 요청 항목(coverage)은 팀이 마저 하는 데만 쓴다. 답 아래에 표·"못 한 것"을 붙이지 않는다(2026-11-22 사용자: 아예 없어야 함).
    const answer = dto !== null ? dto.answer :(stop?.report(result.partial ?? null) ?? '답을 만들지 못했어요. 질문을 조금 더 구체적으로 다시 해 주세요.');
    await this.deps.memory.save(WorkMemory.fromAnswer({ id: this.deps.newId(), at: this.at(), question: input, answer, citedFiles: citedPaths(claims), basis }));
    this.turns.push({ input, result: stop === null ? `답: ${answer.slice(0, KEPT_RESULT_CHARS)}` : `답을 끝내지 못함: ${stop.turnNote(result.partial ?? null)}` });
    return { kind: 'answer', answer, checked, costUsd: result.usage.costUsd + extraCostUsd, durationMs: this.deps.now() - started, basis, canGoDeeper: depth === 'light', ...toolsPart(result.usage.tools) };
  }

  /**
   * 답의 요청 항목 표를 보고, 사용자에게 받을 것 없이 덜 된 항목이나 읽겠다고 하고 열지 않은 곳이 있으면 같은 팀원을 다시 부른다(deep 만, 최대 FOLLOW_UPS 번).
   * 다시 부른 결과를 읽지 못하거나 막히면 그 전 답을 쓴다. extraCostUsd: 최종 결과 말고 앞서 쓴 호출들의 비용.
   */
  private async finishAsks(first: Asked, depth: 'light' | 'deep', seen: readonly string[] = []): Promise<{ result: MemberResult; coverage: RequestCoverage; extraCostUsd: number }> {
    let result = first.result;
    let opened = [...seen, ...(first.result.opened ?? [])];
    let coverage = CoverageDto.read(result.output, opened);
    let extraCostUsd = 0;
    for (let round = 0; round < FOLLOW_UPS; round += 1) {
      // 큰 대화를 이어 다시 읽고 답 전체를 다시 쓰면 본 답보다 비싸다. 그때는 남은 항목을 보여 주고 "더 깊게"는 사용자가 고른다
      if (contextSize(result) > FOLLOW_UP_CONTEXT_MAX) break;
      const previous = this.tryRead(() => AnswerDto.from(result.output));
      const followUp = depth === 'deep' && previous !== null ? coverage.followUp() : null;
      if (followUp === null) break;
      this.deps.progress.step(round === 0 ? '빠진 항목을 마저 확인할게요' : '아직 남은 항목을 한 번 더 확인할게요', 'answerer');
      const again = await first.again([`<previous_answer>\n${previous!.answer}\n</previous_answer>`, followUp]);
      if (again.blocked || this.tryRead(() => AnswerDto.from(again.output)) === null) {
        extraCostUsd += again.usage.costUsd;
        break;
      }
      extraCostUsd += result.usage.costUsd;
      result = again;
      opened = [...opened, ...(again.opened ?? [])];
      coverage = CoverageDto.read(again.output, opened);
    }
    return { result, coverage, extraCostUsd };
  }

  /** 인용한 파일 읽기. 현재 레포에 없으면 경로가 가리키는 함께 읽는 레포에서 읽는다(읽기 전용, 비밀·루트 밖은 그 레포의 읽기가 막는다). */
  private async readCited(path: string, also: readonly AlsoRepo[]): Promise<string | null> {
    const own = await this.deps.workspace.readFile(path);
    if (own !== null) return own;
    for (const hit of RepoPaths.ownersOf(path, also)) {
      const content = (await also.find((r) => r.name === hit.name)?.read?.(hit.path)) ?? null;
      if (content !== null) return content;
    }
    return null;
  }

  // ── 내 변경 검토 (/review) ───────────────────────────────

  /** 사용자가 만든 변경을 리뷰어에게 보이고, 지적의 근거는 rauha가 확인한다. 파일은 고치지 않고 기억에도 남기지 않는다. */
  async review(target: string | null): Promise<TurnOutcome> {
    const started = this.deps.now();
    const changes = await this.deps.workspace.reviewChanges(target);
    const files = changes.map((c) => c.path);
    if (changes.length === 0) return { kind: 'review', target, files, checked: [], summary: '', durationMs: this.deps.now() - started };

    const present = changes.filter((c) => c.kind !== 'deleted').map((c) => c.path);
    const contents = await Promise.all(present.map(async (path) => ({ path, content: await this.deps.workspace.readFile(path) })));
    const result = await this.member(
      'reviewer',
      [
        `<today>${this.deps.today()}</today>`,
        `<review_request>\n${target === null ? '커밋하지 않은 변경' : `${target}와 갈라진 뒤의 변경`}을 검토해 달라는 사용자 요청입니다.\n</review_request>`,
        `<changed_files>\n${changes.map((c) => `${c.kind} ${c.path}`).join('\n')}\n</changed_files>`,
        FilesBlockDto.of(contents).toBlock(),
        '<task>사용자가 직접 만든 변경을 검토하세요. 업무 지시서는 없습니다. 파일은 고치지 않습니다.</task>',
      ],
      REVIEWER_REPORT_SCHEMA,
      {},
    );
    if (result.blocked) return { kind: 'blocked', ...result.blocked };
    const report = this.tryRead(() => ReviewReportDto.from(result.output));
    const claims = report?.claims() ?? [];
    const cited = new Map(await Promise.all(citedPaths(claims).map(async (path) => [path, await this.deps.workspace.readFile(path)] as const)));
    const checked = FactCheck.of(claims, {
      files: cited,
      passedTests: [],
      fetched: new Map(result.fetched.map((p) => [normalizeUrl(p.url), p.body])),
      userStatements: [],
      records: [],
    }).all();
    this.turns.push({ input: target === null ? '/review' : `/review ${target}`, result: `검토: 근거가 확인된 지적 ${checked.filter((c) => !c.isGuess).length}개` });
    return { kind: 'review', target, files, checked, summary: report?.summary ?? '리뷰 결과를 읽지 못했어요.', durationMs: this.deps.now() - started };
  }

  // ── 지난 작업 고르기 ─────────────────────────────────────

  /** 흐릿하게 가리킨 지난 작업을 기억에서 찾아 사용자에게 고르게 한다. 하나여도 묻는다. 화면이 없으면 새 작업. */
  private async pastCandidates(query: string, mode: Route['mode']): Promise<readonly Recall[]> {
    // 작업이면 질문·답을 걸러 낸 뒤에도 후보가 남도록 넉넉히 찾는다.
    return mode === 'work' || mode === 'feature' ? continuable(await this.deps.memory.search(query, CANDIDATES * 3), CANDIDATES) : this.deps.memory.search(query, CANDIDATES);
  }

  /** 앞 대화가 없을 때만 기억을 뒤진다(검색 호출은 팀원 호출이 아니다). */
  private async lacksPastTarget(input: string, route: Route, conversation: string | null): Promise<boolean> {
    const asks = { text: input, refersToPast: route.refersToPast, hasConversation: conversation !== null, hasPastWork: false };
    if (!PastReference.lacksTarget(asks)) return false;
    const found = await this.pastCandidates(route.pastQuery ?? input, route.mode);
    return PastReference.lacksTarget({ ...asks, hasPastWork: found.length > 0 });
  }

  private async pickPast(query: string, mode: Route['mode']): Promise<Recall | null> {
    if (!this.deps.user.interactive) return null;
    const candidates = await this.pastCandidates(query, mode);
    if (candidates.length === 0) return null;
    const picked = await this.deps.user.pickPast(candidates.map((c) => ({ id: c.work.id, title: c.work.text.split('\n')[0]!, at: c.work.at })));
    return candidates.find((c) => c.work.id === picked) ?? null;
  }

  // ── 도움 ──────────────────────────────────────────────────

  private conversation(): string | null {
    if (this.turns.length === 0) return null;
    const recent = this.turns.slice(-CONVERSATION_TURNS);
    return recent
      .map((t, i) => `- 사용자: ${t.input}\n  결과: ${i === recent.length - 1 ? t.result : t.result.slice(0, OLDER_RESULT_CHARS)}`)
      .join('\n');
  }

  private callFor(role: MemberRole, outputSchema: Record<string, unknown>, canWrite: (path: string) => boolean = () => false, tier?: ModelTier, setting?: RoleSetting): PreparedCall {
    return { role, setting: setting ?? (tier === undefined ? this.deps.roles.get(role) : this.deps.roles.forAssignment(role, tier)), outputSchema, canWrite };
  }

  private async member(role: MemberRole, parts: readonly string[], outputSchema: Record<string, unknown>, options: MemberOptions): Promise<MemberResult> {
    const call = this.callFor(role, outputSchema, options.canWrite, options.tier, options.setting);
    const additionalDirectories = options.dirs ?? [];
    // 질문을 나누고 답하는 건 사용자에게 한 가지 일로 보이므로 누가 하는지 밝히지 않는다.
    if (options.quiet !== true) this.deps.progress.step('작업 중…', role);
    const result = await this.deps.team.run({
      ...call,
      userMessage: parts.filter((p) => p !== '').join('\n\n'),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
      ...(additionalDirectories.length > 0 ? { additionalDirectories } : {}),
      ...((options.kits?.length ?? 0) > 0 ? { kits: options.kits } : {}),
      ...(options.request !== undefined ? { request: options.request } : {}),
      ...(options.continueFrom !== undefined ? { continueFrom: options.continueFrom } : {}),
      ...((options.crew?.length ?? 0) > 0 ? { crew: options.crew } : {}),
      ...(options.onStep !== undefined ? { onStep: options.onStep } : {}),
    });
    this.costUsd += result.usage.costUsd;
    this.calls[call.setting.tier] += 1;
    return result;
  }

  /** 읽을 수 없는 출력은 null(그때는 "읽지 못했어요"로 보인다) */
  private tryRead<T>(read: () => T): T | null {
    try {
      return read();
    } catch {
      return null;
    }
  }

  private at(): string {
    return new Date(this.deps.now()).toISOString();
  }
}

/** 다음에 이을 때 다시 읽힐 대화 크기: 마지막 턴의 맥락. 모르면 누적 토큰으로 어림한다 */
function contextSize(result: MemberResult): number {
  return result.contextTokens ?? result.usage.inputTokens + result.usage.cacheReadTokens;
}
