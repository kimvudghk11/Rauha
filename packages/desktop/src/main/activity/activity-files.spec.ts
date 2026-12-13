import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, appendFileSync, readdirSync, mkdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ActivityFiles, meetingNotesSince, localDay } from './activity-files.js';

const fresh = () => mkdtempSync(join(tmpdir(), 'rauha-act-'));
const at = (iso: string) => Date.parse(iso);

describe('하루 기억 파일', () => {
  it('자정을 넘는 구간은 시작 날 파일에, since 이후 모든 날을 읽는다', () => {
    const dir = fresh();
    const f = new ActivityFiles(dir);
    const late = at('2026-12-13T23:50:00');
    f.append({ app: 'Slack', title: 'a', start: late, end: late + 20 * 60_000 });
    f.append({ app: 'Code', title: 'b', start: at('2026-12-14T10:00:00'), end: at('2026-12-14T10:30:00') });
    expect(readdirSync(dir).sort()).toEqual(['2026-12-13.jsonl', '2026-12-14.jsonl']);
    expect(f.read('2026-12-13').map((s) => s.app)).toEqual(['Slack', 'Code']);
    expect(f.read('2026-12-14').map((s) => s.app)).toEqual(['Code']);
  });
  it('깨진 줄은 건너뛴다', () => {
    const dir = fresh();
    const f = new ActivityFiles(dir);
    f.append({ app: 'Slack', title: 'a', start: at('2026-12-14T10:00:00'), end: at('2026-12-14T10:10:00') });
    appendFileSync(join(dir, '2026-12-14.jsonl'), '{oops\n{"app":1}\n');
    expect(f.read('2026-12-14').length).toBe(1);
  });
  it('7일 지난 파일을 지운다', () => {
    const dir = fresh();
    for (const d of ['2026-12-01', '2026-12-07', '2026-12-08', '2026-12-14']) writeFileSync(join(dir, `${d}.jsonl`), '');
    writeFileSync(join(dir, 'note.txt'), '');
    new ActivityFiles(dir).prune('2026-12-14');
    expect(readdirSync(dir).sort()).toEqual(['2026-12-08.jsonl', '2026-12-14.jsonl', 'note.txt']);
  });
  it('clear 는 기록을 전부 지운다', () => {
    const dir = fresh();
    const f = new ActivityFiles(dir);
    f.append({ app: 'Slack', title: 'a', start: Date.now(), end: Date.now() });
    f.clear();
    expect(f.read('2000-01-01')).toEqual([]);
  });
  it('현지 날짜로 나눈다', () => {
    expect(localDay(new Date(2026, 11, 14, 0, 5).getTime())).toBe('2026-12-14');
  });
});

describe('회의 노트 읽기', () => {
  it('기간 안 회의 노트의 제목과 내 할 일을 읽는다', () => {
    const dir = fresh();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a.md'), '# 회의: 주간 회의\n\n2026\n\n## 요약\n\n요약\n\n## 내 할 일\n\n- [ ] 보고서 (기한: 금요일)\n- [ ] 리뷰\n\n## 다른 사람 할 일\n\n- 민수: 문서\n');
    writeFileSync(join(dir, 'old.md'), '# 회의: 옛 회의\n');
    utimesSync(join(dir, 'old.md'), new Date('2026-01-01'), new Date('2026-01-01'));
    writeFileSync(join(dir, 'x.txt'), '');
    expect(meetingNotesSince(dir, at('2026-12-01T00:00:00'))).toEqual([{ title: '주간 회의', myTasks: ['보고서 (기한: 금요일)', '리뷰'] }]);
  });
  it('폴더가 없으면 빈 목록', () => {
    expect(meetingNotesSince(join(fresh(), 'none'), 0)).toEqual([]);
  });
});
