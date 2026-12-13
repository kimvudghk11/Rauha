import { DomainError } from '../../../shared/domain-error.js';

/** 회의 하나를 정리한 결과. 내 할 일은 할 일 카드로, 나머지는 회의 노트로 간다. */
export interface MeetingSummary {
  readonly title: string;
  readonly summary: string;
  readonly decisions: readonly string[];
  readonly myTasks: readonly { readonly text: string; readonly due: string | null }[];
  readonly othersTasks: readonly { readonly who: string; readonly text: string; readonly due: string | null }[];
  /** 누가 맡았는지 애매한 일: 내 할 일에 넣지 않고 확인 필요로 */
  readonly unsure: readonly string[];
}

export const MEETING_TRANSCRIPT_LIMIT = 120_000;
const TITLE_MAX = 80;
const LINE_MAX = 300;
const SUMMARY_MAX = 2000;
const LIST_MAX = 30;

export const MEETING_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short topic of the meeting in the meeting language, without words like "회의" or "meeting" (the app adds them)' },
    summary: { type: 'string', description: 'What was discussed, 3-6 short lines' },
    decisions: { type: 'array', items: { type: 'string' } },
    myTasks: {
      type: 'array',
      description: 'Tasks the user (나) took on: what they said they would do, or what someone asked them and they accepted',
      items: { type: 'object', properties: { text: { type: 'string' }, due: { type: 'string', description: 'Deadline as said in the meeting, empty if none' } }, required: ['text'] },
    },
    othersTasks: {
      type: 'array',
      items: { type: 'object', properties: { who: { type: 'string' }, text: { type: 'string' }, due: { type: 'string', description: 'Deadline as said in the meeting, empty if none' } }, required: ['who', 'text'] },
    },
    unsure: { type: 'array', description: 'Tasks where it is not clear who took them', items: { type: 'string' } },
  },
  required: ['title', 'summary', 'decisions', 'myTasks', 'othersTasks', 'unsure'],
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const cut = (s: string, max: number): string => [...s].slice(0, max).join('').trim();
const line = (v: unknown): string => (typeof v === 'string' ? cut(v.replace(/\s+/g, ' ').trim(), LINE_MAX) : '');
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const key = (s: string): string => s.replace(/\s+/g, '').toLowerCase();
/** 사람 이름 비교: 공백·호칭(님·씨)을 떼고 소문자로 */
const person = (s: string): string => key(s).replace(/(님|씨)$/u, '');
const isMe = (who: string, myNames: readonly string[]): boolean => {
  const w = person(who);
  return w !== '' && myNames.map(person).some((n) => n.length >= 2 && (w === n || w.includes(n)));
};

/** "글 (금요일까지)" → 글과 기한 */
function splitDue(text: string): { text: string; due: string } {
  const m = /^(.*\S)\s*\(([^()]+)\)$/u.exec(text);
  return m === null ? { text, due: '' } : { text: m[1]!.trim(), due: m[2]!.trim() };
}

function uniqueLines(v: unknown): string[] {
  const out: string[] = [];
  for (const item of list(v)) {
    const text = line(item);
    if (text !== '' && !out.some((o) => key(o) === key(text))) out.push(text);
  }
  return out.slice(0, LIST_MAX);
}

export class MeetingSummaryDto {
  private constructor() {}

  /** myNames: 내 이름 후보. 남의 일로 들어왔어도 맡은 사람이 나면 내 할 일로 옮긴다 */
  static from(output: unknown, myNames: readonly string[] = []): MeetingSummary {
    if (!isObject(output)) throw new DomainError('MEETING_SUMMARY_FAILED', 'Could not summarize the meeting.');
    const title = cut(line(output['title']).replace(/^회의\s*:\s*/u, ''), TITLE_MAX) || '회의';
    const summary = typeof output['summary'] === 'string' ? cut(output['summary'].trim(), SUMMARY_MAX) : '';
    const othersTasks: { who: string; text: string; due: string | null }[] = [];
    const assignedToMe: { text: string; due: string }[] = [];
    for (const item of list(output['othersTasks'])) {
      if (!isObject(item)) continue;
      const text = line(item['text']);
      if (text === '' || othersTasks.some((o) => key(o.text) === key(text))) continue;
      const who = line(item['who']) || '누군가';
      const due = line(item['due']);
      if (isMe(who, myNames)) assignedToMe.push(due === '' ? splitDue(text) : { text, due });
      else othersTasks.push({ who, text, due: due === '' ? null : due });
    }
    const unsure = uniqueLines(output['unsure']);
    const fromModel = list(output['myTasks'])
      .filter(isObject)
      .map((item) => ({ text: line(item['text']), due: line(item['due']) }));
    const myTasks: { text: string; due: string | null }[] = [];
    for (const { text, due } of [...fromModel, ...assignedToMe]) {
      if (text === '' || myTasks.some((m) => key(m.text) === key(text))) continue;
      // 남의 일로도 나온 것은 누가 맡았는지 애매하다: 내 할 일에 넣지 않는다
      if (othersTasks.some((o) => key(o.text) === key(text))) {
        if (!unsure.some((u) => key(u) === key(text))) unsure.push(text);
        continue;
      }
      myTasks.push({ text, due: due === '' ? null : due });
    }
    return { title, summary, decisions: uniqueLines(output['decisions']), myTasks: myTasks.slice(0, LIST_MAX), othersTasks: othersTasks.slice(0, LIST_MAX), unsure: unsure.slice(0, LIST_MAX) };
  }
}

/** 모델에 보낼 글: 회의 글(상한까지) + 내 이름 후보 + 어디서 온 글인지 */
export function meetingSummaryPrompt(transcript: string, myNames: readonly string[], pasted: boolean): string {
  const body = transcript.length > MEETING_TRANSCRIPT_LIMIT ? `${transcript.slice(0, MEETING_TRANSCRIPT_LIMIT)}\n(transcript cut here)` : transcript;
  const source = pasted
    ? 'This transcript was pasted from a meeting app. Speaker names are as the app wrote them.'
    : 'This transcript was made on the user\'s computer. Lines starting with "나:" are the user (microphone). Lines starting with "상대:" are other people (computer audio).';
  const names = myNames.filter((n) => n.trim() !== '');
  return [source, names.length > 0 ? `The user's name may appear as: ${names.join(', ')}.` : 'The user\'s name is not known.', '', 'Transcript:', body].join('\n');
}
