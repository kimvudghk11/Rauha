import { describe, expect, it } from 'vitest';
import type { ActivitySpan } from '../../shared/activity/activity-log.js';
import { ActivityRecorder, type ActivityRecorderDeps, type ForegroundReader } from './activity-recorder.js';

function setup(over: Partial<ActivityRecorderDeps> = {}) {
  let now = 1_000_000;
  let next: unknown = { app: 'Slack', title: '#dev' };
  const written: ActivitySpan[] = [];
  const state = { idle: 0, locked: false, enabled: true, reads: 0, stops: 0, made: 0, fail: false };
  const reader = (): ForegroundReader => {
    state.made += 1;
    return {
      read: async () => {
        state.reads += 1;
        if (state.fail) throw new Error('ps died');
        return next;
      },
      stop: () => void (state.stops += 1),
    };
  };
  const rec = new ActivityRecorder({
    reader,
    write: (s) => void written.push(s),
    idleSeconds: () => state.idle,
    locked: () => state.locked,
    now: () => now,
    settings: () => ({ enabled: state.enabled, titles: true, excluded: [] }),
    ...over,
  });
  return { rec, written, state, tick: (ms: number) => (now += ms), show: (v: unknown) => (next = v) };
}

describe('하루 기억 기록기', () => {
  it('꺼져 있으면 읽지 않는다', async () => {
    const t = setup();
    t.state.enabled = false;
    await t.rec.tick();
    expect(t.state.reads).toBe(0);
  });
  it('창이 바뀌면 닫힌 구간을 파일에 쓴다', async () => {
    const t = setup();
    await t.rec.tick();
    t.tick(30_000);
    await t.rec.tick();
    t.show({ app: 'Code', title: 'a.ts' });
    t.tick(30_000);
    await t.rec.tick();
    expect(t.written).toEqual([{ app: 'Slack', title: '#dev', start: 1_000_000, end: 1_060_000 }]);
  });
  it('자리 비움 5분 이상이면 건너뛰고 앞 구간을 닫는다', async () => {
    const t = setup();
    await t.rec.tick();
    t.state.idle = 301;
    t.tick(30_000);
    await t.rec.tick();
    expect(t.state.reads).toBe(1);
    expect(t.written.length).toBe(1);
  });
  it('잠금 중이면 건너뛴다', async () => {
    const t = setup();
    t.state.locked = true;
    await t.rec.tick();
    expect(t.state.reads).toBe(0);
  });
  it('남기면 안 되는 창(비밀번호 관리자)은 앞 구간을 닫고 적지 않는다', async () => {
    const t = setup();
    await t.rec.tick();
    t.show({ app: '1Password', title: 'vault' });
    t.tick(30_000);
    await t.rec.tick();
    t.tick(30_000);
    await t.rec.tick();
    expect(t.written.map((s) => s.app)).toEqual(['Slack']);
  });
  it('끄면 열린 구간을 쓰고 읽기를 멈춘다', async () => {
    const t = setup();
    await t.rec.tick();
    t.state.enabled = false;
    t.tick(30_000);
    await t.rec.tick();
    expect(t.written.length).toBe(1);
    expect(t.state.stops).toBe(1);
  });
  it('stop 은 열린 구간을 쓰고 읽기를 멈춘다', async () => {
    const t = setup();
    await t.rec.tick();
    t.rec.stop();
    expect(t.written.length).toBe(1);
    expect(t.state.stops).toBe(1);
  });
  it('읽기가 실패하면 읽기를 새로 만들고 다음 tick 은 계속된다', async () => {
    const t = setup();
    t.state.fail = true;
    await t.rec.tick();
    t.state.fail = false;
    t.tick(30_000);
    await t.rec.tick();
    expect(t.state.made).toBe(2);
    expect(t.rec.open?.app).toBe('Slack');
  });
});
