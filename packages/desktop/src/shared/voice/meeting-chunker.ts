/**
 * 회의 소리를 30초쯤의 조각으로 자른다(받아쓰기 한 번에 넘길 크기).
 * 30초가 지나면 말이 끊긴 곳(0.4초 조용)에서 자르고, 45초면 말하는 중이어도 자른다. 5초 넘게 조용해도 자른다(조용한 소리를 쌓지 않게).
 * 말한 길이가 0.5초도 안 되는 조각은 받아쓸 것이 없으니 버린다. 소리 크기 판단은 SpeechGate 와 같은 방식(바닥 따라가기).
 */
import { rms } from './speech-gate.js';

const TARGET_MS = 30_000;
const MAX_MS = 45_000;
const CUT_SILENCE_MS = 400;
const IDLE_SILENCE_MS = 5_000;
const MIN_VOICED_MS = 500;
const PRE_ROLL_MS = 300;
const MIN_LEVEL = 0.012;

export class MeetingChunker {
  private floor = 0.004;
  private parts: Float32Array[] = [];
  private len = 0;
  private voiced = 0;
  private silent = 0;
  private collecting = false;

  private constructor(private readonly rate: number) {}

  static start(sampleRate: number): MeetingChunker {
    return new MeetingChunker(sampleRate);
  }

  /** 소리 한 토막을 넣는다. 조각이 다 찼으면 그 소리를 돌려준다(아니면 null) */
  push(frame: Float32Array): Float32Array | null {
    const level = rms(frame);
    const loud = level > Math.max(this.floor * 4, MIN_LEVEL);
    if (!loud) this.floor = this.floor * 0.95 + level * 0.05;
    this.parts.push(frame);
    this.len += frame.length;
    if (!this.collecting) {
      if (!loud) {
        while (this.parts.length > 1 && this.len - this.parts[0]!.length >= this.ms(PRE_ROLL_MS)) this.len -= this.parts.shift()!.length;
        return null;
      }
      this.collecting = true;
    }
    if (loud) {
      this.voiced += frame.length;
      this.silent = 0;
    } else this.silent += frame.length;
    const pause = this.len >= this.ms(TARGET_MS) && this.silent >= this.ms(CUT_SILENCE_MS);
    if (pause || this.len >= this.ms(MAX_MS) || this.silent >= this.ms(IDLE_SILENCE_MS)) return this.flush();
    return null;
  }

  /** 남은 소리를 조각으로 돌려준다(끝낼 때). 말이 거의 없었으면 null */
  flush(): Float32Array | null {
    const out = this.collecting && this.voiced >= this.ms(MIN_VOICED_MS) ? concat(this.parts, this.len) : null;
    this.parts = [];
    this.len = 0;
    this.voiced = 0;
    this.silent = 0;
    this.collecting = false;
    return out;
  }

  private ms(n: number): number {
    return (this.rate * n) / 1000;
  }
}

function concat(parts: readonly Float32Array[], len: number): Float32Array {
  const out = new Float32Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
