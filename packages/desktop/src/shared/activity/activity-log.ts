import type { ActivitySample } from './activity-sample.js';

/** 같은 창을 이어서 본 한 구간(epoch ms) */
export interface ActivitySpan {
  readonly app: string;
  readonly title: string;
  readonly start: number;
  readonly end: number;
}

export interface MeetingNoteBrief {
  readonly title: string;
  readonly myTasks: readonly string[];
}

/** 30초 간격이 조금 밀려도 이어 보게 */
const GAP_MS = 45_000;
const LOG_MAX = 4000;
const TITLES_PER_APP = 8;
const MIN_MS = 60_000;

/** 하루 기억 구간 잇기: 같은 앱·제목이 간격 안에 다시 오면 늘리고, 바뀌거나 끊기면 앞 구간을 닫는다 */
export class ActivityTimeline {
  private constructor(readonly open: ActivitySpan | null) {}

  static of(spans: readonly ActivitySpan[]): ActivityTimeline {
    return new ActivityTimeline(spans.at(-1) ?? null);
  }

  observe(sample: ActivitySample | null, now: number, gapMs = GAP_MS): { timeline: ActivityTimeline; closed: ActivitySpan | null } {
    const open = this.open;
    if (open !== null && sample !== null && open.app === sample.app && open.title === sample.title && now - open.end <= gapMs) {
      return { timeline: new ActivityTimeline({ ...open, end: now }), closed: null };
    }
    // 끊긴 쪽은 마지막으로 본 때까지, 바로 바뀐 쪽은 바뀐 때까지 본 것으로 친다
    const closed = open === null ? null : { ...open, end: now - open.end <= gapMs ? now : open.end };
    const next = sample === null ? null : { app: sample.app, title: sample.title, start: now, end: now };
    return { timeline: new ActivityTimeline(next), closed };
  }
}

const minutes = (ms: number): number => Math.round(ms / 60_000);

/** 스탠드업에 붙일 하루 기억(앱별 오래 본 순, 제목별 합계, 회의 노트). 넣을 것이 없으면 빈 글 */
export function dayLogText(spans: readonly ActivitySpan[], meetings: readonly MeetingNoteBrief[], since: string): string {
  const apps = new Map<string, Map<string, number>>();
  for (const s of spans) {
    const titles = apps.get(s.app) ?? new Map<string, number>();
    titles.set(s.title, (titles.get(s.title) ?? 0) + Math.max(0, s.end - s.start));
    apps.set(s.app, titles);
  }
  const total = (m: Map<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);
  const sections: string[] = [];
  for (const [app, titles] of [...apps].sort((a, b) => total(b[1]) - total(a[1]))) {
    if (total(titles) < MIN_MS) continue;
    const lines = [...titles]
      .filter(([title, ms]) => title !== '' && ms >= MIN_MS)
      .sort((a, b) => b[1] - a[1])
      .slice(0, TITLES_PER_APP)
      .map(([title, ms]) => `- ${title} (${minutes(ms)}분)`);
    sections.push([`■ ${app} (${minutes(total(titles))}분)`, ...lines].join('\n'));
  }
  if (meetings.length > 0) sections.push(['■ 회의', ...meetings.flatMap((m) => [`- ${m.title}`, ...m.myTasks.map((t) => `  - 내 할 일: ${t}`)])].join('\n'));
  if (sections.length === 0) return '';
  const head = `<day_log since="${since}">\nrauha 가 이 PC 에 적어 둔 맨 앞 창(앱·창 제목)과 회의 노트입니다. 앱·창 제목 기록일 뿐이에요. 무엇을 했는지 지어내지 말고 본 것으로 쓰세요(예: "결제 설계 문서 검토").`;
  const tail = '\n</day_log>';
  let body = '';
  for (const s of sections) {
    const next = `${body}\n${s}`;
    if (head.length + next.length + tail.length > LOG_MAX) break;
    body = next;
  }
  return `${head}${body}${tail}`;
}
