import { describe, expect, it } from 'vitest';
import { isMeetingChannel, MEETING_IPC } from './meeting-ipc.js';

describe('회의 창 통로', () => {
  it('meeting: 로 시작하는 통로만 회의 통로다', () => {
    for (const ch of Object.values(MEETING_IPC)) expect(isMeetingChannel(ch)).toBe(true);
    expect(isMeetingChannel('ask:submit')).toBe(false);
    expect(isMeetingChannel('todo:apply')).toBe(false);
  });
});
