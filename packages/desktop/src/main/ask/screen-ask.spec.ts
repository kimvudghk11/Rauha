import { describe, expect, it } from 'vitest';
import { ASK_IPC, type AskView } from '../../shared/ask-ipc.js';
import type { AskJobFacts, CaptureOutcome } from '../../shared/screen-ask.js';
import { ScreenAsk, type ScreenAskDeps } from './screen-ask.js';

function harness(over: Partial<ScreenAskDeps> = {}) {
  const calls: string[] = [];
  const opened: AskView[] = [];
  const updated: AskView[] = [];
  const sent: { text: string; jpeg: Uint8Array | null }[] = [];
  const notices: string[] = [];
  const keys = new Map<string, () => void>();
  let n = 0;
  const deps: ScreenAskDeps = {
    register: (acc, fn) => (calls.push(`register ${acc}`), keys.set(acc, fn), true),
    unregister: (acc) => void (calls.push(`unregister ${acc}`), keys.delete(acc)),
    capture: async () => (calls.push('capture'), { outcome: { kind: 'ok', thumb: 'data:x' } as CaptureOutcome, jpeg: new Uint8Array([1, 2]) }),
    panel: {
      open: (v) => void (calls.push('open'), opened.push(v)),
      update: (v) => void updated.push(v),
      hide: () => void calls.push('hide'),
      fit: () => undefined,
    },
    submit: async (text, jpeg) => (sent.push({ text, jpeg }), { id: `job${++n}` }),
    refusal: () => null,
    openMain: (id) => void calls.push(`openMain ${id}`),
    openPermission: () => void calls.push('permission'),
    notify: (x) => void notices.push(x.body),
    askedFromScreen: (id) => void calls.push(`delfi ${id}`),
    ...over,
  };
  return { ask: new ScreenAsk(deps), calls, opened, updated, sent, notices, keys };
}

const facts = (o: Partial<AskJobFacts>): AskJobFacts => ({ status: 'running', result: null, lastLine: null, stopReason: null, ...o });

describe('ScreenAsk', () => {
  it('켜져 있으면 단축키를 등록하고, 못 쓰면 한 번만 알린다', () => {
    const h = harness({ register: () => false });
    h.ask.apply({ enabled: true, shortcut: 'Ctrl+Shift+Space' });
    h.ask.apply({ enabled: true, shortcut: 'Ctrl+Shift+Space' });
    expect(h.notices).toHaveLength(1);
    expect(h.notices[0]).toMatch(/Ctrl\+Shift\+Space/);
  });

  it('바꾼 단축키는 앞 것을 풀고 새로 등록하며, 끄면 풀기만 한다', () => {
    const h = harness();
    h.ask.apply({ enabled: true, shortcut: 'Ctrl+Shift+Space' });
    h.ask.apply({ enabled: true, shortcut: 'Alt+Q' });
    h.ask.apply({ enabled: false, shortcut: 'Alt+Q' });
    expect(h.calls).toEqual(['register Ctrl+Shift+Space', 'unregister Ctrl+Shift+Space', 'register Alt+Q', 'unregister Alt+Q']);
  });

  it('단축키를 누르면 찍은 뒤에 창을 연다', async () => {
    const h = harness();
    await h.ask.trigger();
    expect(h.calls).toEqual(['hide', 'capture', 'open']);
    expect(h.opened[0]).toEqual({ capture: { kind: 'ok', thumb: 'data:x' }, state: { kind: 'idle' }, hasLast: false, fresh: true, question: null });
  });

  it('화면을 붙여 보내고, 썸네일을 뺐으면 화면 없이 보낸다', async () => {
    const h = harness();
    await h.ask.trigger();
    await h.ask.handle(ASK_IPC.submit, '이 에러 뭐야?', true);
    await h.ask.trigger();
    await h.ask.handle(ASK_IPC.submit, '화면 없이', false);
    expect(h.sent).toEqual([{ text: '이 에러 뭐야?', jpeg: new Uint8Array([1, 2]) }, { text: '화면 없이', jpeg: null }]);
  });

  it('일을 못 받는 때면 이유를 보여 주고 보내지 않는다', async () => {
    const h = harness({ refusal: () => 'Pick a work folder in rauha first.' });
    await h.ask.trigger();
    expect(h.opened[0]?.state).toEqual({ kind: 'refused', reason: 'Pick a work folder in rauha first.' });
    await h.ask.handle(ASK_IPC.submit, '질문', true);
    expect(h.sent).toEqual([]);
    expect(h.updated.at(-1)?.state).toEqual({ kind: 'refused', reason: 'Pick a work folder in rauha first.' });
  });

  it('보낸 일의 상태가 바뀌면 창에 그리고 델피에게 알린다', async () => {
    const h = harness();
    await h.ask.trigger();
    await h.ask.handle(ASK_IPC.submit, '질문', true);
    expect(h.calls).toContain('delfi job1');
    expect(h.updated.at(-1)?.state).toEqual({ kind: 'working', line: null });
    h.ask.boardChanged((id) => (id === 'job1' ? facts({ status: 'done', result: '답' }) : null));
    expect(h.updated.at(-1)?.state).toEqual({ kind: 'answer', markdown: '답' });
    const before = h.updated.length;
    h.ask.boardChanged(() => facts({ status: 'done', result: '답' }));
    expect(h.updated).toHaveLength(before);
  });

  it('다시 누르면 새 빈 창이고 앞 답으로 돌아갈 수 있다', async () => {
    const h = harness();
    await h.ask.trigger();
    await h.ask.handle(ASK_IPC.submit, '질문', true);
    await h.ask.trigger();
    expect(h.opened[1]).toMatchObject({ state: { kind: 'idle' }, hasLast: true, fresh: true });
    await h.ask.handle(ASK_IPC.lastAnswer);
    h.ask.boardChanged((id) => (id === 'job1' ? facts({ status: 'done', result: '앞 답' }) : null));
    expect(h.updated.at(-1)).toMatchObject({ state: { kind: 'answer', markdown: '앞 답' }, hasLast: false, fresh: false });
  });

  it('본 창에서 이어 보기는 그 일을 열고 질문 창을 숨긴다', async () => {
    const h = harness();
    await h.ask.trigger();
    await h.ask.handle(ASK_IPC.submit, '질문', true);
    await h.ask.handle(ASK_IPC.openMain);
    expect(h.calls.slice(-2)).toEqual(['openMain job1', 'hide']);
  });
});

describe('ScreenAsk 화면 표시', () => {
  it('썸네일을 빼고 보낸 뒤에는 화면이 못 찍힌 것이 아니라 붙이지 않은 것으로 보인다', async () => {
    const h = harness();
    await h.ask.trigger();
    await h.ask.handle(ASK_IPC.submit, '질문', false);
    expect(h.updated.at(-1)?.capture).toEqual({ kind: 'none' });
  });

  it('델피를 눌러 다시 열면 그 답을 보여 주고 화면은 붙이지 않은 것으로 보인다', () => {
    const h = harness();
    h.ask.reopen('job9', facts({ status: 'done', result: '답' }));
    expect(h.opened[0]).toEqual({ capture: { kind: 'none' }, state: { kind: 'answer', markdown: '답' }, hasLast: false, fresh: false, question: null });
  });
});

describe('ScreenAsk 질문 글', () => {
  it('보낸 질문 글을 함께 보여 주고, 앞 답으로 돌아가면 그 질문 글로 바뀐다', async () => {
    const h = harness();
    await h.ask.trigger();
    expect(h.opened[0]?.question).toBeNull();
    await h.ask.handle(ASK_IPC.submit, ' 첫 질문 ', true);
    expect(h.updated.at(-1)?.question).toBe('첫 질문');
    await h.ask.trigger();
    expect(h.opened[1]?.question).toBeNull();
    await h.ask.handle(ASK_IPC.submit, '둘째 질문', true);
    await h.ask.handle(ASK_IPC.lastAnswer);
    expect(h.updated.at(-1)?.question).toBe('첫 질문');
  });
});

describe('ScreenAsk 다시 찍기', () => {
  it('질문 창이 떠 있어도 찍기 전에 숨겨서 질문 창이 사진에 들어가지 않는다', async () => {
    const h = harness();
    await h.ask.trigger();
    await h.ask.trigger();
    expect(h.calls).toEqual(['hide', 'capture', 'open', 'hide', 'capture', 'open']);
  });
});
