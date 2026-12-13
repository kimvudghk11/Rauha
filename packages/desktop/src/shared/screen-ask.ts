import type { JobStatus } from '@rauha/core/jobs';

/**
 * 화면 보고 묻기(떠 있는 질문 창)의 규칙. 단축키 검사, 찍은 화면 크기, 보낼지 말지, 일 상태 → 질문 창 상태.
 * Electron·Node 를 쓰지 않는 순수 값이다(main·화면이 함께 쓴다).
 */

export const DEFAULT_ASK_SHORTCUT = 'CommandOrControl+Shift+Space';

/** 맥에서 화면 기록 권한이 없을 때 보이는 안내 */
export const SCREEN_PERMISSION_HINT = 'Turn on rauha in System Settings → Privacy & Security → Screen Recording, then try again.';

const MODIFIERS = new Map(['CommandOrControl', 'CmdOrCtrl', 'Command', 'Cmd', 'Control', 'Ctrl', 'Alt', 'Option', 'Shift', 'Super'].map((m) => [m.toLowerCase(), m]));
const NAMED_KEYS = new Map(['Space', 'Tab', 'Enter', 'Backspace', 'Up', 'Down', 'Left', 'Right'].map((k) => [k.toLowerCase(), k]));

function keyName(part: string): string | null {
  if (/^[a-z0-9]$/i.test(part)) return part.toUpperCase();
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(part)) return part.toUpperCase();
  if (/^[`\-=[\];',./]$/.test(part)) return part;
  return NAMED_KEYS.get(part.toLowerCase()) ?? null;
}

/** Electron 단축키 글. 수정키 하나 이상(겹치지 않게) + 수정키 아닌 키 정확히 하나. 표기를 맞춰 돌려주고, 아니면 null */
export function parseShortcut(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const parts = text.split('+').map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => p === '')) return null;
  const mods = parts.slice(0, -1).map((p) => MODIFIERS.get(p.toLowerCase()) ?? null);
  if (mods.some((m) => m === null) || new Set(mods).size !== mods.length) return null;
  const key = keyName(parts[parts.length - 1] as string);
  return key === null ? null : [...(mods as string[]), key].join('+');
}

/** 찍을 크기: 비율을 지키며 긴 변을 maxSide 이하로(이미 작으면 그대로) */
export function fitCapture(width: number, height: number, maxSide = 1920): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** 화면 찍기 결과: 찍음(작은 미리보기 data URL), 권한 없음(맥), 못 찍음, 붙이지 않음(다시 연 질문 창) */
export type CaptureOutcome = { readonly kind: 'ok'; readonly thumb: string } | { readonly kind: 'denied' } | { readonly kind: 'failed' } | { readonly kind: 'none' };

/** 보내기 전 질문: 찍은 화면을 붙일지(✕ 로 뺄 수 있다). 값은 불변이다. */
export class AskDraft {
  private constructor(
    readonly capture: CaptureOutcome,
    private readonly removed: boolean,
  ) {}

  static start(capture: CaptureOutcome): AskDraft {
    return new AskDraft(capture, false);
  }

  withoutShot(): AskDraft {
    return new AskDraft(this.capture, true);
  }

  get sendsShot(): boolean {
    return this.capture.kind === 'ok' && !this.removed;
  }
}

export type AskPanelState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'working'; readonly line: string | null }
  | { readonly kind: 'answer'; readonly markdown: string }
  | { readonly kind: 'approval' }
  | { readonly kind: 'stopped'; readonly reason: string };

/** 질문 창이 보는 일 하나의 사실 */
export interface AskJobFacts {
  readonly status: JobStatus;
  readonly result: string | null;
  readonly lastLine: string | null;
  readonly stopReason: string | null;
}

export function askPanelState(job: AskJobFacts | null): AskPanelState {
  if (job === null) return { kind: 'idle' };
  if (job.status === 'waiting') return { kind: 'approval' };
  if (job.status === 'stopped') return { kind: 'stopped', reason: job.stopReason ?? 'Stopped.' };
  if (job.status === 'done') return job.result === null ? { kind: 'stopped', reason: 'Finished without an answer.' } : { kind: 'answer', markdown: job.result };
  return { kind: 'working', line: job.lastLine };
}

/** 다른 앱이 단축키를 이미 쓸 때 알림 */
export function shortcutTakenNotice(shortcut: string): { title: string; body: string } {
  return { title: 'Screen ask shortcut is taken', body: `Another app already uses ${shortcut}. Pick a different shortcut in rauha Settings → Screen ask.` };
}
