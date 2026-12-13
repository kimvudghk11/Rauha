import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MeetingSummary } from '@rauha/core';
import { MeetingFiles } from './meeting-files.js';
import { MeetingService, type MeetingServiceDeps, type MeetingView } from './meeting-service.js';
import { ASR_SMALL, ASR_TURBO } from '../../shared/meeting/asr-pace.js';
import { MEETING_MAX_MS } from '../../shared/meeting/meeting-session.js';

const SUMMARY: MeetingSummary = { title: '주간', summary: '요약', decisions: [], myTasks: [{ text: '보고서', due: null }], othersTasks: [], unsure: [] };
const SEC30 = new Float32Array(16000 * 30);

function setup(over: Partial<MeetingServiceDeps> = {}) {
  let now = 1_000_000;
  let n = 0;
  const log = { models: [] as string[], todos: [] as unknown[], notes: [] as unknown[], notices: [] as string[], views: [] as MeetingView[], summarized: [] as { text: string; pasted: boolean }[] };
  const files = new MeetingFiles(mkdtempSync(join(tmpdir(), 'rauha-ms-')));
  const deps: MeetingServiceDeps = {
    files,
    transcribe: async (model) => {
      log.models.push(model);
      return '말';
    },
    summarize: async (text, pasted) => {
      log.summarized.push({ text, pasted });
      return SUMMARY;
    },
    addTodo: async (card) => void log.todos.push(card),
    addNote: async (title, summary, path) => void log.notes.push({ title, summary, path }),
    onChange: (v) => log.views.push(v),
    notify: (t) => log.notices.push(t),
    now: () => now,
    newId: () => `m${(n += 1)}`,
    ...over,
  };
  const svc = new MeetingService(deps);
  return { svc, log, files, tick: (ms: number) => (now += ms) };
}

describe('회의 비서 흐름', () => {
  it('시작하면 받아쓰는 중이 되고 파일을 연다', () => {
    const { svc, files } = setup();
    expect(svc.start()).toBe(true);
    expect(svc.view.state).toBe('recording');
    expect(files.unfinished()).toEqual(['m1']);
    expect(svc.start()).toBe(false);
  });
  it('조각을 받아써 파일에 덧붙인다, 빈 글은 덧붙이지 않는다', async () => {
    let i = 0;
    const { svc, files } = setup({ transcribe: async () => (++i === 1 ? '안녕' : '  ') });
    svc.start();
    await svc.segment('me', 0, SEC30);
    await svc.segment('them', 30_000, SEC30);
    expect(files.read('m1').toPrompt()).toBe('나: 안녕');
  });
  it('조각 처리 시간이 길면 다음 조각부터 small 모델로', async () => {
    const t = setup();
    const slow = setup({
      transcribe: async (model) => {
        slow.log.models.push(model);
        slow.tick(25_000);
        return '말';
      },
    });
    void t;
    slow.svc.start();
    for (let k = 0; k < 4; k += 1) await slow.svc.segment('me', k * 30_000, SEC30);
    expect(slow.log.models).toEqual([ASR_TURBO, ASR_TURBO, ASR_TURBO, ASR_SMALL]);
  });
  it('모델을 내려받거나 올리는 중에 처리한 조각은 속도 판단에 넣지 않는다', async () => {
    let ready = false;
    const slow = setup({
      isReady: () => ready,
      transcribe: async (model) => {
        slow.log.models.push(model);
        slow.tick(ready ? 1000 : 60_000);
        return '말';
      },
    });
    slow.svc.start();
    for (let k = 0; k < 3; k += 1) await slow.svc.segment('me', k * 30_000, SEC30);
    ready = true;
    for (let k = 3; k < 6; k += 1) await slow.svc.segment('me', k * 30_000, SEC30);
    expect(slow.log.models.every((m) => m === ASR_TURBO)).toBe(true);
  });
  it('끝내면 정리해 카드와 노트를 넣고 파일을 닫는다', async () => {
    const { svc, log, files } = setup();
    svc.start();
    await svc.segment('me', 0, SEC30);
    await svc.stop();
    expect(log.summarized).toEqual([{ text: '나: 말', pasted: false }]);
    expect(log.todos).toEqual([expect.objectContaining({ title: '회의: 주간', checklist: ['보고서'] })]);
    expect(log.notes).toEqual([expect.objectContaining({ title: '회의: 주간', summary: '요약' })]);
    expect(files.unfinished()).toEqual([]);
    expect(svc.view.state).toBe('idle');
    expect(log.notices.at(-1)).toContain('할 일 1개');
  });
  it('받아쓴 말이 없으면 정리하지 않고 알리고 파일을 버린다', async () => {
    const { svc, log, files } = setup();
    svc.start();
    await svc.stop();
    expect(log.summarized).toEqual([]);
    expect(log.notices.at(-1)).toContain('받아쓴 말이 없어요');
    expect(files.unfinished()).toEqual([]);
    expect(svc.view.state).toBe('idle');
  });
  it('정리가 실패하면 파일을 남기고 failedId 를 알린다', async () => {
    const { svc, log, files } = setup({
      summarize: async () => {
        throw new Error('limit');
      },
    });
    svc.start();
    await svc.segment('me', 0, SEC30);
    await svc.stop();
    expect(files.unfinished()).toEqual(['m1']);
    expect(svc.view).toEqual(expect.objectContaining({ state: 'idle', failedId: 'm1' }));
    expect(log.notices.at(-1)).toContain('다시 정리');
  });
  it('다시 정리하면 남은 파일로 정리한다', async () => {
    let fail = true;
    const { svc, log, files } = setup({
      summarize: async (text, pasted) => {
        if (fail) throw new Error('x');
        log.summarized.push({ text, pasted });
        return SUMMARY;
      },
    });
    svc.start();
    await svc.segment('them', 0, SEC30);
    await svc.stop();
    fail = false;
    await svc.retry('m1');
    expect(log.summarized).toEqual([{ text: '상대: 말', pasted: false }]);
    expect(files.unfinished()).toEqual([]);
    expect(svc.view.failedId).toBeNull();
  });
  it('붙여넣은 기록은 pasted=true 로 정리한다', async () => {
    const { svc, log } = setup();
    await svc.pasted('  Alice: 내일까지 해 주세요\nMe: 네  ');
    expect(log.summarized).toEqual([{ text: 'Alice: 내일까지 해 주세요\nMe: 네', pasted: true }]);
    expect(log.todos.length).toBe(1);
  });
  it('빈 붙여넣기는 정리하지 않는다', async () => {
    const { svc, log } = setup();
    await svc.pasted('   ');
    expect(log.summarized).toEqual([]);
  });
  it('받아쓰는 중이 아닐 때 조각은 버린다', async () => {
    const { svc, log } = setup();
    await svc.segment('me', 0, SEC30);
    expect(log.models).toEqual([]);
  });
  it('3시간이 지나면 tick 이 끝내기를 부른다', async () => {
    const { svc, tick, log } = setup();
    svc.start();
    await svc.segment('me', 0, SEC30);
    tick(MEETING_MAX_MS);
    await svc.tick();
    expect(log.summarized.length).toBe(1);
  });
  it('3시간이 지나면 알약에 끝내기를 부탁한다(남은 말을 보내고 끝내게), 부탁할 곳이 없으면 바로 끝낸다', async () => {
    let asked = 0;
    const withPill = setup({ requestFinish: () => (asked += 1) > 0 });
    withPill.svc.start();
    withPill.tick(MEETING_MAX_MS);
    await withPill.svc.tick();
    await withPill.svc.tick();
    expect(asked).toBe(1);
    expect(withPill.svc.view.state).toBe('recording');
    const noPill = setup({ requestFinish: () => false });
    noPill.svc.start();
    await noPill.svc.segment('me', 0, SEC30);
    noPill.tick(MEETING_MAX_MS);
    await noPill.svc.tick();
    expect(noPill.log.summarized.length).toBe(1);
  });
  it('부탁한 뒤 5초가 지나도 안 끝나면 그냥 끝낸다', async () => {
    const t = setup({ requestFinish: () => true });
    t.svc.start();
    await t.svc.segment('me', 0, SEC30);
    t.tick(MEETING_MAX_MS);
    await t.svc.tick();
    t.tick(5000);
    await t.svc.tick();
    expect(t.log.summarized.length).toBe(1);
  });
  it('끝내는 중에 받아쓰던 조각도 받아쓴 뒤 정리한다', async () => {
    let release: () => void = () => undefined;
    const { svc, log } = setup({
      transcribe: () => new Promise((r) => (release = () => r('늦은 말'))),
    });
    svc.start();
    const pending = svc.segment('me', 0, SEC30);
    const stopping = svc.stop();
    await new Promise((r) => setTimeout(r, 0));
    expect(log.summarized).toEqual([]);
    release();
    await pending;
    await stopping;
    expect(log.summarized).toEqual([{ text: '나: 늦은 말', pasted: false }]);
  });
  it('마이크만이면 알약 글에 표시한다', () => {
    const { svc } = setup();
    svc.start();
    svc.micOnly();
    expect(svc.view.micOnly).toBe(true);
    expect(svc.view.pill).toContain('마이크만');
  });
});
