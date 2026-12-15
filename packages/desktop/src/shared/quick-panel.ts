/** 바탕화면 델피를 누르면 뜨는 작은 창. 이 창은 'quick:' 로 시작하는 통로만 쓸 수 있다(ipc-guard) */
export const QUICK_IPC = {
  /** main → 창: 보일 것 */
  view: 'quick:view',
  /** 창 → main: 허락 답(once | deny) */
  answer: 'quick:answer',
  /** 창 → main: 지금 일에 이어서 말하기 */
  followUp: 'quick:follow-up',
  /** 창 → main: 할 일·메모 한 줄 넣기 */
  add: 'quick:add',
  openMain: 'quick:open-main',
  hide: 'quick:hide',
  fit: 'quick:fit',
} as const;

export const isQuickChannel = (channel: string): boolean => channel.startsWith('quick:');

export type QuickMode = 'home' | 'todo' | 'memo';

export interface QuickApproval {
  readonly id: string;
  readonly who: string;
  readonly headline: string;
  /** 질문 카드(방향 고르기·계획 승인)는 여기서 답하지 않고 rauha 에서 연다 */
  readonly simple: boolean;
}

export interface QuickJob {
  readonly id: string;
  readonly request: string;
  readonly live: boolean;
  readonly line: string;
}

export interface QuickView {
  readonly mode: QuickMode;
  readonly approvals: readonly QuickApproval[];
  readonly job: QuickJob | null;
  /** 방금 한 일의 결과 한 줄(넣었어요·실패 이유) */
  readonly notice: string | null;
}

export interface QuickBridge {
  answer(id: string, kind: 'once' | 'deny'): void;
  followUp(jobId: string, text: string): void;
  add(kind: 'todo' | 'memo', text: string): void;
  openMain(jobId: string | null): void;
  hide(): void;
  fit(height: number): void;
  onView(listener: (view: QuickView) => void): void;
}

interface JobFacts {
  readonly id: string;
  readonly request: string;
  readonly status: 'queued' | 'running' | 'waiting' | 'done' | 'stopped';
  readonly lastLine: string | null;
  readonly result: string | null;
  readonly stopReason: string | null;
}

const LINE_MAX = 160;
const short = (t: string): string => {
  const one = t.replace(/\s+/g, ' ').trim();
  return one.length > LINE_MAX ? `${one.slice(0, LINE_MAX - 1)}…` : one;
};

/** 빠른 창에 보일 일: 도는 일이 있으면 그것, 없으면 델피가 마지막으로 맡은 일(없으면 가장 최근 일) */
export function quickJob(jobs: readonly JobFacts[], preferId: string | null): QuickJob | null {
  const live = (j: JobFacts): boolean => j.status === 'queued' || j.status === 'running' || j.status === 'waiting';
  const pick = [...jobs].reverse().find(live) ?? jobs.find((j) => j.id === preferId) ?? jobs.at(-1);
  if (pick === undefined) return null;
  const line = live(pick) ? (pick.lastLine ?? 'Working…') : pick.status === 'stopped' ? (pick.stopReason ?? 'Stopped') : (pick.result ?? 'Done');
  return { id: pick.id, request: short(pick.request), live: live(pick), line: short(line) };
}
