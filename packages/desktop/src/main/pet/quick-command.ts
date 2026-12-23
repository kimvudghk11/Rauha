import type { CommandBook } from '../../shared/command-book.js';

/** 델피 옆 작은 대화창에서 친 글: 팀에 보낼 글, 대화창에 보일 안내, 또는 앱이 할 일(탭 열기·기록 비우기·닫기) */
export type QuickInput =
  | { readonly kind: 'send'; readonly text: string }
  | { readonly kind: 'notice'; readonly text: string }
  | { readonly kind: 'tab'; readonly tab: string }
  | { readonly kind: 'clear' }
  | { readonly kind: 'close' };

/** 명령이 지금 상태를 읽을 곳. main 이 채운다. */
export interface QuickContext {
  readonly jobs: readonly { readonly status: string; readonly request: string }[];
  readonly limit: number;
  readonly usage: { readonly session: { readonly percent: number } | null; readonly weekly: { readonly percent: number } | null };
  /** Claude Code 명령 파일(~/.claude/commands)을 펼친 글, 없으면 null */
  readonly lookup: (name: string, args: string) => string | null;
}

const pct = (w: { percent: number } | null): string => (w === null ? '아직 못 읽었어요' : `${Math.round(w.percent)}%`);
const NEEDS_BIG_WINDOW = ' 은(는) rauha 큰 창에서 써 주세요.';

/**
 * 큰 창과 같은 규칙(CommandBook)으로 `/이름 …` 을 읽는다. 기본 명령·내 명령은 펼쳐 보내고, 앱 명령은 여기서 처리하거나 안내한다.
 * rauha 명령이 아니면 Claude Code 명령 파일로 펼쳐 보내고, 그것도 없으면 모델에 보내지 않고 안내한다. `//`로 시작하면 한 칸 떼고 글 그대로 보낸다.
 */
export function quickInput(raw: string, book: CommandBook, ctx: QuickContext): QuickInput {
  const r = book.resolve(raw);
  switch (r.kind) {
    case 'text':
      return { kind: 'send', text: r.text.trim() };
    case 'send':
      return { kind: 'send', text: r.text };
    case 'list':
      return { kind: 'notice', text: `쓸 수 있는 명령: ${book.active().map((c) => `/${c.name}`).join(' ')}` };
    case 'unknown': {
      const expanded = ctx.lookup(r.name, raw.trim().slice(1 + r.name.length).trim());
      if (expanded !== null && expanded !== '') return { kind: 'send', text: expanded };
      return { kind: 'notice', text: `/${r.name} 은(는) 명령이 아니에요. / 만 치면 목록이 나와요. 글 그대로 보내려면 // 로 시작하세요.` };
    }
    case 'off':
      return { kind: 'notice', text: `/${r.command.name} 은(는) 꺼져 있어요. rauha 의 명령어 탭에서 켜 주세요.` };
    case 'usage':
      return { kind: 'notice', text: `빠진 것: ${r.missing.join(', ')}. 사용법: ${r.command.usage()}` };
    case 'app':
      return app(r.action, r.tab, r.command.name, ctx);
  }
}

function app(action: string, tab: string | null, name: string, ctx: QuickContext): QuickInput {
  const count = (s: string) => ctx.jobs.filter((j) => j.status === s).length;
  switch (action) {
    case 'tab':
      return tab === null ? { kind: 'notice', text: `/${name}${NEEDS_BIG_WINDOW}` } : { kind: 'tab', tab };
    case 'clear':
      return { kind: 'clear' };
    case 'close':
      return { kind: 'close' };
    case 'status':
      return { kind: 'notice', text: `일하는 중 ${count('running')} · 허락 기다림 ${count('waiting')} · 대기 ${count('queued')} (동시에 ${ctx.limit}개까지)` };
    case 'queue': {
      const waiting = ctx.jobs.filter((j) => j.status === 'queued');
      return { kind: 'notice', text: waiting.length === 0 ? '기다리는 작업이 없어요.' : waiting.map((j, i) => `${i + 1}. ${j.request}`).join(' / ') };
    }
    case 'usage':
      return { kind: 'notice', text: `세션(5시간) ${pct(ctx.usage.session)} · 이번 주 ${pct(ctx.usage.weekly)}` };
    case 'retry': {
      const last = ctx.jobs[ctx.jobs.length - 1];
      return last === undefined ? { kind: 'notice', text: '다시 보낼 요청이 아직 없어요.' } : { kind: 'send', text: last.request };
    }
    default:
      return { kind: 'notice', text: `/${name}${NEEDS_BIG_WINDOW}` };
  }
}
