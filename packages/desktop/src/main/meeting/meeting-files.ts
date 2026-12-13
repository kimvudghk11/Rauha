/**
 * 회의 글 파일(dataDir/meetings). 받아쓰는 동안은 `<id>.txt` 에 줄을 덧붙여(앱이 죽어도 남게),
 * 정리가 끝나면 `<id>.md`(노트)로 바꾸고 .txt 를 지운다. 소리는 여기 오지 않는다(글만).
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeetingTranscript, type MeetingLine } from '../../shared/meeting/meeting-transcript.js';

const ID = /^[A-Za-z0-9_-]{1,80}$/;

export class MeetingFiles {
  constructor(private readonly dir: string) {}

  private file(id: string, ext: 'txt' | 'md'): string {
    if (!ID.test(id)) throw new Error('잘못된 회의 id');
    return join(this.dir, `${id}.${ext}`);
  }

  open(id: string): void {
    const path = this.file(id, 'txt');
    mkdirSync(this.dir, { recursive: true });
    if (!existsSync(path)) writeFileSync(path, '');
  }

  append(id: string, line: MeetingLine): void {
    appendFileSync(this.file(id, 'txt'), MeetingTranscript.fileLine(line));
  }

  read(id: string): MeetingTranscript {
    try {
      return MeetingTranscript.fromFile(readFileSync(this.file(id, 'txt'), 'utf8'));
    } catch {
      return MeetingTranscript.empty();
    }
  }

  /** 노트를 쓰고 받아쓰던 파일을 닫는다. 노트 경로를 돌려준다 */
  finish(id: string, noteMd: string): string {
    const note = this.file(id, 'md');
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(note, noteMd);
    rmSync(this.file(id, 'txt'), { force: true });
    return note;
  }

  drop(id: string): void {
    rmSync(this.file(id, 'txt'), { force: true });
  }

  /** 정리하지 못하고 남은 회의(앱이 죽었거나 정리가 실패) */
  unfinished(): string[] {
    try {
      return readdirSync(this.dir)
        .filter((n) => n.endsWith('.txt'))
        .map((n) => n.slice(0, -4))
        .filter((id) => ID.test(id));
    } catch {
      return [];
    }
  }
}
