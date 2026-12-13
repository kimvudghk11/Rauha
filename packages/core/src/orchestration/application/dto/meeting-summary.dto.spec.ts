import { describe, expect, it } from 'vitest';
import { MeetingSummaryDto, meetingSummaryPrompt, MEETING_TRANSCRIPT_LIMIT } from './meeting-summary.dto.js';

const base = { title: '주간 회의', summary: '요약', decisions: [], myTasks: [], othersTasks: [], unsure: [] };

describe('회의 정리 결과', () => {
  it('제목이 비면 "회의"로, 80자를 넘으면 자른다', () => {
    expect(MeetingSummaryDto.from({ ...base, title: '  ' }).title).toBe('회의');
    expect([...MeetingSummaryDto.from({ ...base, title: '가'.repeat(100) }).title].length).toBe(80);
  });
  it('내 할 일은 빈 글과 같은 글을 한 번만 남긴다', () => {
    const s = MeetingSummaryDto.from({ ...base, myTasks: [{ text: ' 보고서 쓰기 ' }, { text: '보고서 쓰기' }, { text: '' }, 'x'] });
    expect(s.myTasks).toEqual([{ text: '보고서 쓰기', due: null }]);
  });
  it('같은 일이 내 할 일과 남의 일에 함께 있으면 내 할 일에서 빼고 확인 필요로 옮긴다', () => {
    const s = MeetingSummaryDto.from({ ...base, myTasks: [{ text: 'API 문서' }], othersTasks: [{ who: '민수', text: 'API 문서' }] });
    expect(s.myTasks).toEqual([]);
    expect(s.othersTasks).toEqual([{ who: '민수', text: 'API 문서', due: null }]);
    expect(s.unsure).toContain('API 문서');
  });
  it('기한은 글일 때만 남긴다', () => {
    const s = MeetingSummaryDto.from({ ...base, myTasks: [{ text: 'a', due: 3 }, { text: 'b', due: ' 금요일 ' }, { text: 'c', due: '' }] });
    expect(s.myTasks.map((t) => t.due)).toEqual([null, '금요일', null]);
  });
  it('남의 일에 이름이 없으면 "누군가"로 둔다', () => {
    expect(MeetingSummaryDto.from({ ...base, othersTasks: [{ text: '배포' }] }).othersTasks).toEqual([{ who: '누군가', text: '배포', due: null }]);
  });
  it('남의 일로 들어왔어도 맡은 사람이 내 이름 후보면 내 할 일로 옮긴다(기한은 괄호에서 꺼낸다)', () => {
    const s = MeetingSummaryDto.from(
      { ...base, othersTasks: [{ who: '김평화 님', text: '오류 메시지 수정 (금요일까지)' }, { who: 'kimvudghk11', text: '체크리스트' }, { who: '민수', text: 'API 문서' }] },
      ['김평화', 'kimvudghk11'],
    );
    expect(s.myTasks).toEqual([
      { text: '오류 메시지 수정', due: '금요일까지' },
      { text: '체크리스트', due: null },
    ]);
    expect(s.othersTasks).toEqual([{ who: '민수', text: 'API 문서', due: null }]);
  });
  it('제목 앞의 "회의:"는 뗀다(카드가 "회의: 회의: …"가 되지 않게)', () => {
    expect(MeetingSummaryDto.from({ ...base, title: '회의: 주간회의' }).title).toBe('주간회의');
  });
  it('다른 사람 할 일도 기한이 글이면 남긴다', () => {
    const s = MeetingSummaryDto.from({ ...base, othersTasks: [{ who: '민수', text: 'API 문서', due: '수요일' }, { who: '지은', text: 'QA', due: 5 }] });
    expect(s.othersTasks).toEqual([
      { who: '민수', text: 'API 문서', due: '수요일' },
      { who: '지은', text: 'QA', due: null },
    ]);
  });
  it('객체가 아니면 MEETING_SUMMARY_FAILED', () => {
    expect(() => MeetingSummaryDto.from(null)).toThrow(expect.objectContaining({ code: 'MEETING_SUMMARY_FAILED' }));
    expect(() => MeetingSummaryDto.from([])).toThrow();
  });
  it('항목 수 상한: 각 목록 30개', () => {
    const many = Array.from({ length: 40 }, (_, i) => `결정 ${i}`);
    const s = MeetingSummaryDto.from({ ...base, decisions: many, myTasks: many.map((text) => ({ text })) });
    expect(s.decisions.length).toBe(30);
    expect(s.myTasks.length).toBe(30);
  });
});

describe('회의 정리 프롬프트', () => {
  it('글을 상한에서 자르고 내 이름 후보와 붙여넣기 여부를 담는다', () => {
    const p = meetingSummaryPrompt('가'.repeat(MEETING_TRANSCRIPT_LIMIT + 1), ['김평화'], true);
    expect(p).toContain('(transcript cut here)');
    expect(p).toContain('pasted from a meeting app');
    expect(p).toContain('김평화');
    const live = meetingSummaryPrompt('나: 안녕', [], false);
    expect(live).not.toContain('pasted from a meeting app');
    expect(live).toContain('나: 안녕');
  });
});
