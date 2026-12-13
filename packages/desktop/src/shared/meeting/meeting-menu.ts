import type { MeetingView } from './meeting-view.js';

export interface MeetingMenuItem {
  readonly kind: 'start' | 'stop' | 'paste' | 'retry' | 'label';
  readonly label: string;
}

/** 트레이 메뉴와 델피 오른쪽 클릭 메뉴에 넣는 회의 항목 */
export function meetingMenu(view: MeetingView | null): MeetingMenuItem[] {
  if (view === null) return [];
  if (view.state === 'recording') return [{ kind: 'stop', label: '회의 끝내기' }];
  if (view.state === 'summarizing') return [{ kind: 'label', label: '회의 정리하는 중…' }];
  const items: MeetingMenuItem[] = [
    { kind: 'start', label: '회의 받아쓰기 시작' },
    { kind: 'paste', label: '회의 기록 붙여넣기…' },
  ];
  if (view.failedId !== null) items.push({ kind: 'retry', label: '회의 다시 정리' });
  return items;
}
