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
const MAX_REPEAT = 3;
const MAX_PHRASE = 6;

/** Whisper 가 잡음·침묵에서 같은 말을 끝없이 되풀이하는 환각: 4번 이상 잇달아 되풀이된 말(1~6 단어)은 한 번만 남긴다 */
function collapseRepeats(text: string): string {
  let words = text.split(' ');
  for (let size = 1; size <= MAX_PHRASE; size += 1) {
    const out: string[] = [];
    let i = 0;
    while (i < words.length) {
      const phrase = words.slice(i, i + size).join(' ');
      let times = 1;
      while (i + (times + 1) * size <= words.length && words.slice(i + times * size, i + (times + 1) * size).join(' ') === phrase) times += 1;
      if (times > MAX_REPEAT) {
        out.push(...words.slice(i, i + size));
        i += times * size;
      } else {
        out.push(words[i]!);
        i += 1;
      }
    }
    words = out;
  }
  return words.join(' ');
}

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
    const text = collapseRepeats(flat(line.text));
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
