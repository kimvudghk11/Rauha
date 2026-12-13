import { describe, expect, it } from 'vitest';
import { ActivityTimeline, dayLogText, type ActivitySpan } from './activity-log.js';

const T0 = Date.parse('2026-12-14T09:00:00+09:00');
const min = (n: number) => n * 60_000;
const slack = { app: 'Slack', title: '#payment-dev' };
const code = { app: 'VS Code', title: 'rauha — main.ts' };

describe('하루 기억 구간', () => {
  it('같은 창이 이어지면 한 구간으로 늘린다', () => {
    let t = ActivityTimeline.of([]);
    t = t.observe(slack, T0).timeline;
    const r = t.observe(slack, T0 + 30_000);
    expect(r.closed).toBeNull();
    expect(r.timeline.open).toEqual({ ...slack, start: T0, end: T0 + 30_000 });
  });
  it('창이 바뀌면 앞 구간을 닫는다', () => {
    const t = ActivityTimeline.of([]).observe(slack, T0).timeline.observe(slack, T0 + 30_000).timeline;
    const r = t.observe(code, T0 + 60_000);
    expect(r.closed).toEqual({ ...slack, start: T0, end: T0 + 60_000 });
    expect(r.timeline.open).toEqual({ ...code, start: T0 + 60_000, end: T0 + 60_000 });
  });
  it('건너뜀(null)이면 앞 구간을 닫는다', () => {
    const t = ActivityTimeline.of([]).observe(slack, T0).timeline;
    const r = t.observe(null, T0 + 30_000);
    expect(r.closed).toEqual({ ...slack, start: T0, end: T0 + 30_000 });
    expect(r.timeline.open).toBeNull();
  });
  it('45초 넘게 끊기면 새 구간', () => {
    const t = ActivityTimeline.of([]).observe(slack, T0).timeline;
    const r = t.observe(slack, T0 + 120_000);
    expect(r.closed).toEqual({ ...slack, start: T0, end: T0 });
    expect(r.timeline.open?.start).toBe(T0 + 120_000);
  });
});

describe('스탠드업용 하루 기억 글', () => {
  const span = (app: string, title: string, start: number, minutes: number): ActivitySpan => ({ app, title, start, end: start + min(minutes) });
  it('앱 합계가 긴 순, 1분 미만은 버린다', () => {
    const text = dayLogText([span('Slack', '#dev', T0, 10), span('VS Code', 'a.ts', T0, 50), span('Notepad', 'memo', T0, 0.5)], [], '2026-12-13');
    expect(text.indexOf('VS Code')).toBeLessThan(text.indexOf('Slack'));
    expect(text).toContain('- a.ts (50분)');
    expect(text).not.toContain('Notepad');
    expect(text.startsWith('<day_log since="2026-12-13">')).toBe(true);
    expect(text).toContain('지어내지');
  });
  it('같은 제목은 합치고 앱마다 제목 8개까지', () => {
    const spans = [span('Chrome', 'A', T0, 3), span('Chrome', 'A', T0 + min(10), 4), ...Array.from({ length: 12 }, (_, i) => span('Chrome', `t${i}`, T0, 2))];
    const text = dayLogText(spans, [], '2026-12-13');
    expect(text).toContain('- A (7분)');
    expect(text.match(/^- /gm)?.length).toBe(8);
  });
  it('제목이 없으면 앱 시간만', () => {
    expect(dayLogText([span('Slack', '', T0, 5)], [], '2026-12-13')).toContain('■ Slack (5분)');
  });
  it('4000자를 넘지 않는다', () => {
    const spans = Array.from({ length: 200 }, (_, i) => span(`App${i}`, '가'.repeat(100), T0, 2));
    expect(dayLogText(spans, [], '2026-12-13').length).toBeLessThanOrEqual(4000);
  });
  it('회의 노트의 제목과 내 할 일을 넣는다', () => {
    const text = dayLogText([], [{ title: '주간 회의', myTasks: ['보고서 (기한: 금요일)'] }], '2026-12-13');
    expect(text).toContain('■ 회의');
    expect(text).toContain('주간 회의');
    expect(text).toContain('내 할 일: 보고서 (기한: 금요일)');
  });
  it('아무것도 없으면 빈 글', () => {
    expect(dayLogText([span('Notepad', 'x', T0, 0.2)], [], '2026-12-13')).toBe('');
  });
});
