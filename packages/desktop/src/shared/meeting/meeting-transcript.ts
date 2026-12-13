/** 회의에서 누가 말했는지: 나(마이크) / 상대(컴퓨터 소리). 사람마다 나누지는 않는다. */
export type Speaker = 'me' | 'them';

export interface MeetingLine {
  readonly speaker: Speaker;
  /** 회의 시작부터 몇 ms 뒤에 말했는지 */
  readonly atMs: number;
  readonly text: string;
}

const LABEL: Record<Speaker, string> = { me: '나', them: '상대' };
const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** 받아쓴 회의 글. 두 갈래(나·상대)를 시간순으로 합친다. */
export class MeetingTranscript {
  private constructor(readonly lines: readonly MeetingLine[]) {}

  static empty(): MeetingTranscript {
    return new MeetingTranscript([]);
  }

  /** 회의 파일(`fileLine` 줄들)에서 다시 만든다. 깨진 줄은 건너뛴다(앱이 쓰다 죽었을 수 있다) */
  static fromFile(text: string): MeetingTranscript {
    let t = MeetingTranscript.empty();
    for (const raw of text.split('\n')) {
      const [at, speaker, ...rest] = raw.split('\t');
      const atMs = Number(at);
      if (rest.length === 0 || !Number.isFinite(atMs) || (speaker !== 'me' && speaker !== 'them')) continue;
      t = t.add({ speaker, atMs, text: rest.join(' ') });
    }
    return t;
  }

  /** 회의 파일에 덧붙일 한 줄 */
  static fileLine(line: MeetingLine): string {
    return `${Math.round(line.atMs)}\t${line.speaker}\t${flat(line.text)}\n`;
  }

  get isEmpty(): boolean {
    return this.lines.length === 0;
  }

  add(line: MeetingLine): MeetingTranscript {
    const text = flat(line.text);
    if (text === '') return this;
    const next = [...this.lines, { speaker: line.speaker, atMs: line.atMs, text }];
    next.sort((a, b) => a.atMs - b.atMs);
    return new MeetingTranscript(next);
  }

  /** 정리 모델에 보낼 글: "나: …" / "상대: …" 줄 */
  toPrompt(): string {
    return this.lines.map((l) => `${LABEL[l.speaker]}: ${l.text}`).join('\n');
  }
}
