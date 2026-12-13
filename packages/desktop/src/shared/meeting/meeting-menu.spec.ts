import { describe, expect, it } from 'vitest';
import { meetingMenu } from './meeting-menu.js';
import type { MeetingView } from './meeting-view.js';

const view = (over: Partial<MeetingView>): MeetingView => ({ state: 'idle', pill: '', micOnly: false, failedId: null, ...over });

describe('회의 메뉴(트레이·델피)', () => {
  it('회의 중이 아니면 "회의 받아쓰기 시작"과 "회의 기록 붙여넣기…"', () => {
    expect(meetingMenu(view({}))).toEqual([
      { kind: 'start', label: '회의 받아쓰기 시작' },
      { kind: 'paste', label: '회의 기록 붙여넣기…' },
    ]);
  });
  it('회의 중이면 "회의 끝내기"만', () => {
    expect(meetingMenu(view({ state: 'recording' }))).toEqual([{ kind: 'stop', label: '회의 끝내기' }]);
  });
  it('정리 중이면 누를 수 없는 안내 한 줄', () => {
    expect(meetingMenu(view({ state: 'summarizing' }))).toEqual([{ kind: 'label', label: '회의 정리하는 중…' }]);
  });
  it('정리하지 못한 회의가 있으면 "회의 다시 정리"를 더한다', () => {
    expect(meetingMenu(view({ failedId: 'm1' })).map((i) => i.kind)).toEqual(['start', 'paste', 'retry']);
  });
  it('회의 비서가 없으면 아무것도 없다', () => {
    expect(meetingMenu(null)).toEqual([]);
  });
});
