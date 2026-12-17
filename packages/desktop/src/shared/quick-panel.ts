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
  /** 창 → main: 대화창에서 말하기(세션 null 이면 Main 에 새 일) */
  say: 'quick:say',
  /** 창 → main: 대화창 세션 고르기 */
  session: 'quick:session',
  /** 창 → main: 예전 우클릭 메뉴(탭·Docker·회의·마이크) */
  menu: 'quick:menu',
  fit: 'quick:fit',
  /** 창 → main: 대화창 크기를 직접 조절(0 이면 자동 크기로) */
  resize: 'quick:resize',
  /** 창 → main: 대화창 고정 켜기·끄기(켜면 포커스를 잃어도 닫히지 않는다) */
  pin: 'quick:pin',
  /** 창 → main: 대화창을 작은 창으로 접기·펼치기(접은 동안도 포커스를 잃어도 닫히지 않는다) */
  collapse: 'quick:collapse',
} as const;

/** 고정·접기는 대화창에만 적용한다. 홈·할 일·메모는 포커스를 잃으면 늘 닫힌다 */
export const keepsQuickOpen = (pinned: boolean, mode: QuickMode | undefined, collapsed = false): boolean => (pinned || collapsed) && mode === 'chat';

/** 접은 대화창 너비(높이는 내용에 맞춘다) */
export const QUICK_COMPACT_WIDTH = 320;

export const isQuickChannel = (channel: string): boolean => channel.startsWith('quick:');

export type QuickMode = 'home' | 'chat' | 'todo' | 'memo';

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
  readonly chat: QuickChat;
  readonly avatar: QuickAvatar;
  /** 구독 한도 세션(5시간)·주간(%만). 아직 못 읽었으면 null */
  readonly usage: { readonly session: { readonly percent: number; readonly resetsAt: string | null } | null; readonly weekly: { readonly percent: number; readonly resetsAt: string | null } | null } | null;
  /** 델피 기준으로 창이 뜬 쪽(크기 조절 손잡이 자리) */
  readonly side?: QuickSide;
  /** 내가 크기를 정해 뒀는지(정했으면 내용 높이로 줄이지 않는다) */
  readonly sized?: boolean;
  /** 대화창을 고정해 뒀는지(고정하면 포커스를 잃거나 Esc 를 눌러도 닫히지 않고 ✕ 로만 닫힌다) */
  readonly pinned?: boolean;
  /** 대화창을 작은 창으로 접어 뒀는지(접으면 마지막 답과 입력칸만 보이고, 고정처럼 안 닫힌다) */
  readonly collapsed?: boolean;
}

/** 대화창 동그라미·이름: role 캐릭터의 이름을 쓰고, image 가 있으면 동그라미만 그 그림 */
export interface QuickAvatar {
  readonly set: string;
  readonly role: string;
  readonly image: string | null;
}

/** 올린 그림 > 고른 캐릭터 > 이 테마의 바탕화면 캐릭터 > 지배인. 그림일 때 이름은 바탕화면 캐릭터 */
export function quickAvatar(chosen: string | null, set: string, deskRole: string | undefined): QuickAvatar {
  const image = chosen?.startsWith('data:') === true ? chosen : null;
  return { set, role: (image === null ? chosen : null) ?? deskRole ?? 'intake', image };
}

export interface QuickMessage {
  readonly id: string;
  readonly me: string;
  readonly reply: string;
  readonly live: boolean;
  readonly stopped: boolean;
}

export interface QuickChat {
  /** 고른 세션(처음 태스크 id), Main 이면 null */
  readonly session: string | null;
  readonly title: string;
  readonly messages: readonly QuickMessage[];
  /** 세션에서 말하면 이 일에 이어 붙인다. Main 이면 null(새 일) */
  readonly replyTo: string | null;
  readonly sessions: readonly { readonly id: string; readonly title: string; readonly live: boolean }[];
  /** 지금 도는 일 개수 */
  readonly live: number;
}

export interface QuickBridge {
  answer(id: string, kind: 'once' | 'deny'): void;
  followUp(jobId: string, text: string): void;
  add(kind: 'todo' | 'memo', text: string): void;
  openMain(jobId: string | null): void;
  hide(): void;
  say(text: string): void;
  session(id: string | null): void;
  menu(): void;
  fit(height: number): void;
  resize(width: number, height: number): void;
  pin(on: boolean): void;
  collapse(on: boolean): void;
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

interface TurnFacts extends JobFacts {
  readonly queuedAt: string;
  readonly thread: string | null;
  readonly inTask: boolean;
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

const REPLY_MAX = 600;
/** 답은 마크다운(표·코드 블록)이 중간에 끊기지 않게 더 길게 둔다 */
const ANSWER_MAX = 4000;
const SHOWN = 6;
const SESSIONS = 8;
const isLive = (j: JobFacts): boolean => j.status === 'queued' || j.status === 'running' || j.status === 'waiting';
const clip = (t: string, max: number): string => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** 우클릭 대화창: Main(rauha 채팅 Main 과 같이 모든 말) 또는 고른 세션의 최근 대화 */
export function quickChat(jobs: readonly TurnFacts[], session: string | null): QuickChat {
  const byTime = [...jobs].sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  const roots = byTime.filter((j) => j.thread === null);
  const picked = session !== null && roots.some((r) => r.id === session) ? session : null;
  const turns = picked === null ? byTime : byTime.filter((j) => j.id === picked || (j.thread === picked && j.inTask));
  const reply = (j: TurnFacts): string => clip((isLive(j) ? (j.lastLine ?? 'Working…') : j.status === 'stopped' ? (j.stopReason ?? 'Stopped') : (j.result ?? 'Done')).trim(), ANSWER_MAX);
  return {
    session: picked,
    title: picked === null ? 'Main' : short(roots.find((r) => r.id === picked)!.request),
    messages: turns.slice(-SHOWN).map((j) => ({ id: j.id, me: clip(j.request.trim(), REPLY_MAX), reply: reply(j), live: isLive(j), stopped: j.status === 'stopped' })),
    replyTo: picked === null ? null : (turns.at(-1)?.id ?? null),
    sessions: [...roots].reverse().slice(0, SESSIONS).map((r) => ({ id: r.id, title: short(r.request), live: byTime.some((j) => (j.id === r.id || j.thread === r.id) && isLive(j)) })),
    live: jobs.filter(isLive).length,
  };
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type QuickSide = 'above' | 'below' | 'left' | 'right';

const GAP = 8;

/** 대화창 자리: 위(델피가 아래쪽일 때) → 아래 → 위아래 다 모자라면 넓은 옆. 늘 화면 안 */
export function placeQuick(pet: Box, area: Box, size: { width: number; height: number }): { side: QuickSide; x: number; y: number } {
  const clampX = (x: number): number => Math.round(Math.min(Math.max(area.x, x), area.x + area.width - size.width));
  const clampY = (y: number): number => Math.round(Math.min(Math.max(area.y, y), area.y + area.height - size.height));
  const room = { above: pet.y - area.y, below: area.y + area.height - (pet.y + pet.height), left: pet.x - area.x, right: area.x + area.width - (pet.x + pet.width) };
  const midX = clampX(pet.x + pet.width / 2 - size.width / 2);
  const need = size.height + GAP;
  if (room.above >= need && room.above >= room.below) return { side: 'above', x: midX, y: pet.y - GAP - size.height };
  if (room.below >= need) return { side: 'below', x: midX, y: pet.y + pet.height + GAP };
  if (room.above >= need) return { side: 'above', x: midX, y: pet.y - GAP - size.height };
  const midY = clampY(pet.y + pet.height / 2 - size.height / 2);
  return room.left >= room.right ? { side: 'left', x: clampX(pet.x - GAP - size.width), y: midY } : { side: 'right', x: clampX(pet.x + pet.width + GAP), y: midY };
}

export const QUICK_CHAT_MIN = { width: 320, height: 300 } as const;

/** 대화창 크기: 너비·높이를 최소~화면 안으로 맞춘다. 0 이하·숫자가 아니면 null(자동 크기) */
export function clampQuickSize(width: unknown, height: unknown, area: { width: number; height: number }): { width: number; height: number } | null {
  if (typeof width !== 'number' || typeof height !== 'number' || !(width > 0) || !(height > 0)) return null;
  const fit = (v: number, min: number, max: number): number => Math.round(Math.min(Math.max(v, min), Math.max(min, max)));
  return { width: fit(width, QUICK_CHAT_MIN.width, area.width), height: fit(height, QUICK_CHAT_MIN.height, area.height) };
}
