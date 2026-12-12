import type { AnalysisUserPort } from '../../analysis/application/ports.js';
import type { DesignApproval, DesignPlan, DesignQuestion } from '../../design/application/ports.js';
import type { LearningBook } from '../domain/learning-book.js';
import type { CompanyBook } from '../domain/company-book.js';
import type { CoverageReport } from '../domain/coverage.js';
import type { CheckedClaim } from '../domain/fact-check.js';
import type { ToolCount } from '../domain/tool-tally.js';
import type { TestRun } from '../domain/test-run.js';
import type { ToolKit } from '../domain/tool-kit.js';
import type { CheckResult } from '../domain/verification.js';
import type { CrewStep } from '../domain/direct-crew.js';
import type { Assumption } from './dto/intake.dto.js';
import type { MemberRole, RoleSetting } from './dto/role-settings.dto.js';

/** 팀원 한 번 호출. 바뀌는 입력(업무 지시서 등)은 userMessage에, 역할 프롬프트는 어댑터가 넣는다. */
export interface MemberCall {
  readonly role: MemberRole;
  readonly setting: RoleSetting;
  readonly userMessage: string;
  /** 이 호출에 쓸 모델 ID. 없으면 등급의 기본 모델. 설정에서 바꾼 이름이나 오류 시 대체 모델이 여기로 온다. */
  readonly model?: string;
  readonly outputSchema: Record<string, unknown>;
  /** 작업 폴더 기준 상대 경로를 이 역할이 쓸 수 있는지(WritePolicy). */
  readonly canWrite: (relPath: string) => boolean;
  /** 이 호출만 멈출 때. 판정을 기다리지 않고 미리 시작한 답변을 버릴 때 쓴다. */
  readonly signal?: AbortSignal;
  /** 작업 폴더 밖에서 더 읽을 수 있는 폴더(여러 저장소에 걸친 질문). 절대 경로. */
  readonly additionalDirectories?: readonly string[];
  /** 더 붙일 도구 묶음(브라우저, AWS 지식). 요청이 그쪽을 가리킬 때만 ToolKits가 고른다. */
  readonly kits?: readonly ToolKit[];
  /** 사용자가 이번에 한 원문 요청. 가드가 커밋·push·PR을 시켰는지 보는 데만 쓴다. */
  readonly request?: string;
  /**
   * 같은 팀원의 앞 호출(MemberResult.sessionId)을 이어서 한다. 그때 읽은 파일이 대화에 남아 있어 다시 읽지 않고,
   * userMessage 에는 새로 할 말만 담는다(설계 대화의 다음 차례, 빠진 항목 마저 하기). 없으면 새 세션.
   */
  readonly continueFrom?: string;
  /** 이 호출(메인 채팅 Claude)이 Agent 도구로 넘길 수 있는 팀원. 사용자가 팀 설정에서 켠 것만, 그 설정 그대로 */
  readonly crew?: readonly CrewCall[];
  /** 세션 안에서 일어나는 일(팀원에게 넘김·도구 사용·돌아옴)을 진행 줄로 받는다 */
  readonly onStep?: (step: CrewStep) => void;
}

/** 메인 채팅 Claude 에게 넘길 수 있는 팀원 하나 */
export interface CrewCall {
  readonly role: MemberRole;
  readonly setting: RoleSetting;
}

/** 미리 띄워 둘 호출. 보낼 메시지만 아직 모른다. */
export type PreparedCall = Omit<MemberCall, 'userMessage' | 'signal' | 'additionalDirectories' | 'kits' | 'request' | 'crew' | 'onStep'>;

export interface MemberUsage {
  readonly model: string;
  readonly durationMs: number;
  readonly costUsd: number;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly denials: readonly string[];
  readonly endReason: string;
  /** 이번 호출이 쓴 도구의 이름별 횟수(내용·경로 없음). 어댑터가 모으지 않으면 없다. */
  readonly tools?: readonly ToolCount[];
}

export interface FetchedPage {
  readonly url: string;
  /** 가져온 본문(앞부분). 남기지 못했으면 null */
  readonly body: string | null;
}

export interface MemberResult {
  /** 구조화 출력. 실패하면 null. */
  readonly output: unknown;
  readonly error: string | null;
  readonly usage: MemberUsage;
  /** 이번 호출에서 팀원이 WebFetch로 실제로 연 주소. web 근거 확인에 쓴다. */
  readonly fetched: readonly FetchedPage[];
  /** 계정 문제(사용 한도, 로그인 안 됨)로 막혔으면 그 내용. 다시 불러도 같은 오류라 바로 멈춘다. 아니면 null이나 없음. */
  readonly blocked?: AccountBlock | null;
  /** 구조화 출력을 못 만들고 멈췄을 때 SDK가 마지막으로 낸 assistant 글(부분 결과). 없으면 null이나 없음. */
  readonly partial?: string | null;
  /** 이번 호출에서 읽기 도구가 연 경로(Read 파일, Grep·Glob 폴더, git -C 저장소). 모으지 않는 구현은 없다. */
  readonly opened?: readonly string[];
  /** 이 호출의 세션. 다음 호출의 continueFrom 으로 넘기면 같은 대화를 잇는다. 모으지 않는 구현은 없다. */
  readonly sessionId?: string;
  /** 마지막 턴의 맥락 크기(입력 + 캐시 쓰기 + 캐시 읽기). 이어 붙일 때 다시 읽힐 대화 크기다. 모으지 않는 구현은 없다. */
  readonly contextTokens?: number;
}

/**
 * 다시 불러도 소용없어 흐름을 바로 끊어야 하는 이유: 계정 문제(사용 한도, 로그인 안 됨)나 사용자가 직접 멈춤.
 * usage-limit의 message에는 풀리는 시각이 들어 있다.
 */
export interface AccountBlock {
  readonly reason: 'usage-limit' | 'login' | 'cancelled';
  readonly message: string;
}

export interface TeamMemberPort {
  run(call: MemberCall): Promise<MemberResult>;
  /** 같은 역할·설정으로 곧 부를 호출을 미리 띄워 둔다(대화 모드에서 기다리는 시간을 줄인다). 쓴 뒤에도 다시 띄워 둔다. */
  prepare?(call: PreparedCall): void;
}

export interface HeldLock {
  release(): Promise<void>;
}

/** 한 폴더에서 동시에 두 작업이 돌지 않게 하는 잠금. 다른 rauha가 잡고 있으면 null. */
export interface WorkLockPort {
  acquire(): Promise<HeldLock | null>;
}

export interface FileChange {
  readonly path: string;
  readonly kind: 'added' | 'modified' | 'deleted';
}

/** HEAD 대비 바뀐 파일 → 내용 해시. 두 스냅숏을 비교해 한 팀원이 바꾼 파일을 구한다. */
export interface WorkspaceSnapshot {
  readonly files: ReadonlyMap<string, string>;
}

export interface WorkspacePort {
  /** 커밋하지 않은 파일 목록. git 저장소가 아니면 null. */
  dirtyFiles(): Promise<string[] | null>;
  /** 프로젝트 파일 목록(추적 중 + 새 파일, 실행 폴더 기준). 접수 팀장이 훑는 시간을 줄인다. */
  listFiles(): Promise<string[]>;
  /** 파일의 최근 커밋 "해시 날짜 제목"(새것부터). 못 읽으면 빈 목록. 구현하지 않으면 붙이지 않는다. */
  recentCommits?(path: string, limit: number): Promise<string[]>;
  /** 근거 확인용 파일 읽기(실행 폴더 기준). 밖이거나 없으면 null. */
  readFile(path: string): Promise<string | null>;
  snapshot(): Promise<WorkspaceSnapshot>;
  changesBetween(before: WorkspaceSnapshot, after: WorkspaceSnapshot): FileChange[];
  changesSinceHead(): Promise<FileChange[]>;
  /** /review 대상 파일. null = 지금 HEAD 대비 커밋 안 한 변경, 브랜치·커밋 = 그것과 갈라진 뒤의 변경. 없는 이름이면 DomainError. */
  reviewChanges(target: string | null): Promise<FileChange[]>;
}

export interface TestsResult {
  readonly run: TestRun;
  readonly ids: readonly string[];
  /** 통과한 테스트의 전체 이름. test 근거 확인에 쓴다. */
  readonly passed: readonly string[];
  readonly digest: string;
  readonly command: string;
}

/** 바뀐 곳 관련만 좁혀 돌린 검사. narrowed=false면 전체를 돌린 것이라 더 확인할 필요가 없다. */
export interface QuickChecksResult {
  readonly results: CheckResult[];
  readonly narrowed: boolean;
}

export interface ChecksPort {
  /** 이 프로젝트에 테스트를 돌릴 방법(test 스크립트)이 있는지. 없으면 테스트 팀원을 부르지 않는다. 구현하지 않으면 부르고 나서 알아낸다. */
  hasTestRunner?(): Promise<boolean>;
  runTests(files: readonly string[]): Promise<TestsResult>;
  /** 바뀐 파일과 관련된 테스트 + 타입 검사 + 린트를 동시에. 좁힐 수 없으면 전체를 돌린다(narrowed=false). */
  runQuick(changedFiles: readonly string[]): Promise<QuickChecksResult>;
  /** 전체 테스트·타입 검사·린트. 없는 검사는 status 'skip'. */
  runSuite(): Promise<CheckResult[]>;
  /** 바뀐 소스 파일의 커버리지(관련 테스트만 돌려 잰다). 도구가 없거나 재지 못하면 null. 구현하지 않으면 재지 않는다. */
  coverage?(changedFiles: readonly string[]): Promise<CoverageReport | null>;
}

export interface RunLogPort {
  recordCall(role: MemberRole, attempt: number, call: MemberCall, result: MemberResult): Promise<void>;
  recordChecks(label: string, results: readonly CheckResult[]): Promise<void>;
  /** 기록 폴더 경로를 돌려준다. */
  finish(summary: Record<string, unknown>, guideMarkdown: string): Promise<string>;
}

/** correct: 맞음(사실로 처리), wrong: 틀림(정정을 넣어 2차 구현), unsure: 모름(추측으로 남김) */
export type FactAnswer = { readonly kind: 'correct' } | { readonly kind: 'wrong'; readonly correction: string } | { readonly kind: 'unsure' };

/** 사용자에게 해석과 추측을 확인받는다. 물어볼 화면이 없으면 interactive가 false이고 아무것도 묻지 않는다. */
export interface UserPort {
  readonly interactive: boolean;
  /** 0 = 추천 해석(chosen), 1.. = alternatives의 순서. */
  choose(assumption: Assumption): Promise<number>;
  /** 코드에 들어갔는데 근거가 확인되지 않은 사실이 맞는지 묻는다. */
  confirmFact(claim: CheckedClaim): Promise<FactAnswer>;
  /** "아까 그 기능"의 후보 중 하나를 고르게 한다. null = 새 작업. */
  pickPast(candidates: readonly PastCandidate[]): Promise<string | null>;
  /** 여러 저장소 작업 공간에서 어느 저장소 일인지 고르게 한다. 고른 이름, 고르지 않으면 null. 없으면 묻지 않는다. */
  pickRepo?(candidates: readonly { readonly name: string; readonly root: string }[]): Promise<string | null>;
  /** 설계 대화: 설계 팀원의 질문 하나에 답하게 한다. 그만두면 null. 없으면 설계 대화를 하지 않는다. */
  discuss?(question: DesignQuestion): Promise<string | null>;
  /** 설계 대화: 설계안을 보여 주고 승인·고칠 점·그만두기를 고르게 한다. */
  approve?(plan: DesignPlan): Promise<DesignApproval>;
  /** 분석: 방향을 고르게 하고 계획을 승인받는다. 없으면 분석은 방향 비교까지만 하고 멈춘다(사용자가 고르기 전에는 설계로 가지 않는다). */
  readonly analysis?: AnalysisUserPort;
}

/** 기억에서 찾은 지난 작업 후보 */
export interface PastCandidate {
  readonly id: string;
  readonly title: string;
  /** ISO 시각 */
  readonly at: string;
}

export interface ProgressPort {
  /** role: 그 팀원이 일을 시작했다는 알림일 때만 넣는다. 화면은 다음 알림까지 그 팀원이 일하는 중으로 보여 준다. */
  step(message: string, role?: MemberRole): void;
}

/** 회사 장부(부서마다 가장 최근 결과의 요약)를 읽고 쓴다. 읽을 수 없으면 빈 장부를 돌려준다. */
export interface CompanyBookPort {
  load(): Promise<CompanyBook>;
  save(book: CompanyBook): Promise<void>;
}

/** 학습 노트(작업에서 쓰인 패턴과 이유)를 읽고 쓴다. 읽을 수 없으면 빈 노트를 돌려준다. */
export interface LearningPort {
  load(): Promise<LearningBook>;
  save(book: LearningBook): Promise<void>;
}
