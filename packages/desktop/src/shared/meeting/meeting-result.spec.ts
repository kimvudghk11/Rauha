import { describe, expect, it } from 'vitest';
import type { MeetingSummary } from '@rauha/core';
import { meetingTodoCard, meetingNoteMarkdown } from './meeting-result.js';
import { MeetingTranscript } from './meeting-transcript.js';

const summary: MeetingSummary = {
  title: '주간 회의',
  summary: '첫 줄\n둘째 줄\n셋째 줄\n넷째 줄',
  decisions: ['금요일 배포'],
  myTasks: [{ text: '보고서 쓰기', due: '금요일' }, { text: '리뷰', due: null }],
  othersTasks: [{ who: '민수', text: 'API 문서', due: '수요일' }],
  unsure: [],
};

describe('회의 정리 → 할 일 카드', () => {
  it('카드 체크리스트는 내 할 일만, 기한은 괄호로', () => {
    const card = meetingTodoCard(summary);
    expect(card.title).toBe('회의: 주간 회의');
    expect(card.checklist).toEqual(['보고서 쓰기 (기한: 금요일)', '리뷰']);
  });
  it('남의 할 일은 카드에 넣지 않는다', () => {
    expect(JSON.stringify(meetingTodoCard(summary))).not.toContain('API 문서');
  });
  it('카드 노트는 요약 앞 3줄과 노트 안내', () => {
    const note = meetingTodoCard(summary).note;
    expect(note).toContain('셋째 줄');
    expect(note).not.toContain('넷째 줄');
    expect(note).toContain('기록 탭의 회의 노트에 전체가 있어요.');
  });
  it('확인 필요가 있으면 카드 노트에 적는다', () => {
    expect(meetingTodoCard({ ...summary, unsure: ['서버 증설'] }).note).toContain('확인 필요: 서버 증설');
  });
});

describe('회의 노트', () => {
  it('빈 섹션을 빼고 받아쓴 글을 마지막에', () => {
    const t = MeetingTranscript.empty().add({ speaker: 'me', atMs: 0, text: '안녕하세요' });
    const md = meetingNoteMarkdown({ ...summary, decisions: [] }, t, '2026-12-13T09:00:00.000Z');
    expect(md.startsWith('# 회의: 주간 회의')).toBe(true);
    expect(md).not.toContain('## 결정');
    expect(md).not.toContain('## 확인 필요');
    expect(md).toContain('- [ ] 보고서 쓰기 (기한: 금요일)');
    expect(md).toContain('- 민수: API 문서 (기한: 수요일)');
    expect(md.trimEnd().endsWith('나: 안녕하세요')).toBe(true);
  });
  it('붙여 넣은 기록은 원문 그대로 넣는다', () => {
    const md = meetingNoteMarkdown(summary, 'Alice: hi\nBob: yo', '2026-12-13T09:00:00.000Z');
    expect(md).toContain('Alice: hi\nBob: yo');
  });
});
