import type { MeetingSummary } from '@rauha/core';
import type { MeetingTranscript } from './meeting-transcript.js';

export interface MeetingTodoCard {
  readonly title: string;
  readonly note: string;
  readonly checklist: readonly string[];
}

const taskLine = (t: { readonly text: string; readonly due: string | null }): string => (t.due === null ? t.text : `${t.text} (기한: ${t.due})`);

/** 할 일 카드: 체크리스트는 내 할 일만(남의 일은 노트에만) */
export function meetingTodoCard(s: MeetingSummary): MeetingTodoCard {
  const lines = s.summary
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .slice(0, 3);
  const note = [...lines, '기록 탭의 회의 노트에 전체가 있어요.', ...(s.unsure.length > 0 ? [`확인 필요: ${s.unsure.join(', ')}`] : [])].join('\n');
  return { title: `회의: ${s.title}`, note, checklist: s.myTasks.map(taskLine) };
}

/** 회의 노트(마크다운): 요약·결정·할 일·확인 필요·받아쓴 글. 빈 섹션은 뺀다 */
export function meetingNoteMarkdown(s: MeetingSummary, transcript: MeetingTranscript | string, startedAtIso: string): string {
  const section = (title: string, items: readonly string[]): string[] => (items.length === 0 ? [] : [`## ${title}`, '', ...items, '']);
  const body = typeof transcript === 'string' ? transcript.trim() : transcript.toPrompt();
  return [
    `# 회의: ${s.title}`,
    '',
    `${startedAtIso.slice(0, 16).replace('T', ' ')}`,
    '',
    ...section('요약', s.summary.trim() === '' ? [] : [s.summary.trim()]),
    ...section('결정', s.decisions.map((d) => `- ${d}`)),
    ...section('내 할 일', s.myTasks.map((t) => `- [ ] ${taskLine(t)}`)),
    ...section('다른 사람 할 일', s.othersTasks.map((t) => `- ${t.who}: ${taskLine(t)}`)),
    ...section('확인 필요', s.unsure.map((u) => `- ${u}`)),
    '## 받아쓴 글',
    '',
    body,
    '',
  ].join('\n');
}
