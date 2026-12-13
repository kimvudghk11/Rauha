/**
 * 하루 기억 파일: dataDir/activity/YYYY-MM-DD.jsonl(구간 한 줄씩, 시작 시각의 현지 날짜). 7일이 지나면 지운다.
 * 회의 비서 노트(meetings/*.md)에서 제목과 내 할 일도 읽는다(스탠드업용).
 */
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ActivitySpan, MeetingNoteBrief } from '../../shared/activity/activity-log.js';

const FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
const DAY_MS = 86_400_000;

/** 이 PC 의 현지 날짜(YYYY-MM-DD) */
export function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const isSpan = (v: unknown): v is ActivitySpan => {
  const o = v as Record<string, unknown> | null;
  return typeof o === 'object' && o !== null && typeof o['app'] === 'string' && typeof o['title'] === 'string' && Number.isFinite(o['start']) && Number.isFinite(o['end']);
};

export class ActivityFiles {
  constructor(private readonly dir: string) {}

  append(span: ActivitySpan): void {
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(join(this.dir, `${localDay(span.start)}.jsonl`), `${JSON.stringify({ app: span.app, title: span.title, start: span.start, end: span.end })}\n`);
  }

  /** since(YYYY-MM-DD) 날부터 지금까지의 구간 */
  read(since: string): ActivitySpan[] {
    const out: ActivitySpan[] = [];
    for (const day of this.days().filter((d) => d >= since)) {
      let text = '';
      try {
        text = readFileSync(join(this.dir, `${day}.jsonl`), 'utf8');
      } catch {
        continue;
      }
      for (const line of text.split('\n')) {
        if (line.trim() === '') continue;
        try {
          const v: unknown = JSON.parse(line);
          if (isSpan(v)) out.push({ app: v.app, title: v.title, start: v.start, end: v.end });
        } catch {
          // 쓰다 꺼진 줄
        }
      }
    }
    return out;
  }

  /** today 를 포함해 keepDays 날만 남기고 지운다 */
  prune(today: string, keepDays = 7): void {
    const cut = new Date(Date.parse(`${today}T00:00:00Z`) - (keepDays - 1) * DAY_MS).toISOString().slice(0, 10);
    for (const day of this.days()) if (day < cut) rmSync(join(this.dir, `${day}.jsonl`), { force: true });
  }

  clear(): void {
    for (const day of this.days()) rmSync(join(this.dir, `${day}.jsonl`), { force: true });
  }

  private days(): string[] {
    try {
      return readdirSync(this.dir)
        .map((n) => FILE.exec(n)?.[1])
        .filter((d): d is string => d !== undefined)
        .sort();
    } catch {
      return [];
    }
  }
}

/** 기간 안(파일 수정 시각 기준) 회의 노트의 제목과 내 할 일 */
export function meetingNotesSince(dir: string, sinceMs: number): MeetingNoteBrief[] {
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.md'));
  } catch {
    return [];
  }
  const out: MeetingNoteBrief[] = [];
  for (const name of names.sort()) {
    try {
      const path = join(dir, name);
      if (statSync(path).mtimeMs < sinceMs) continue;
      const lines = readFileSync(path, 'utf8').split('\n');
      const title = /^# 회의:\s*(.+)$/.exec(lines[0] ?? '')?.[1]?.trim();
      if (title === undefined) continue;
      const at = lines.findIndex((l) => l.trim() === '## 내 할 일');
      const myTasks: string[] = [];
      for (const l of at < 0 ? [] : lines.slice(at + 1)) {
        if (l.startsWith('## ')) break;
        const m = /^- \[ \] (.+)$/.exec(l.trim());
        if (m !== null) myTasks.push(m[1]!);
      }
      out.push({ title, myTasks });
    } catch {
      // 못 읽는 노트는 건너뛴다
    }
  }
  return out;
}
