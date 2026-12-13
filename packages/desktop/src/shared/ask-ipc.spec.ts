import { describe, expect, it } from 'vitest';
import { ASK_IPC, isAskChannel } from './ask-ipc.js';

describe('질문 창 통로', () => {
  it('질문 창 통로는 ask: 로 시작하는 것만이다', () => {
    expect(Object.values(ASK_IPC).every(isAskChannel)).toBe(true);
    expect(isAskChannel('pet:click')).toBe(false);
    expect(isAskChannel('submit')).toBe(false);
  });
});
