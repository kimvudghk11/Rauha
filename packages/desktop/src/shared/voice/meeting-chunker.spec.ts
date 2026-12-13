import { describe, expect, it } from 'vitest';
import { MeetingChunker } from './meeting-chunker.js';

const RATE = 16000;
const FRAME = 2048;
const quiet = () => new Float32Array(FRAME).map(() => (Math.random() - 0.5) * 0.002);
const loud = () => new Float32Array(FRAME).map((_, i) => Math.sin(i / 3) * 0.2);
const seconds = (s: number) => Math.ceil((s * RATE) / FRAME);

function feed(c: MeetingChunker, n: number, make: () => Float32Array): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < n; i += 1) {
    const seg = c.push(make());
    if (seg !== null) out.push(seg);
  }
  return out;
}

describe('회의 30초 조각', () => {
  it('조용한 소리만 들어오면 조각을 내지 않는다', () => {
    const c = MeetingChunker.start(RATE);
    expect(feed(c, seconds(70), quiet)).toEqual([]);
    expect(c.flush()).toBeNull();
  });
  it('30초가 지나고 조용해지면 자른다', () => {
    const c = MeetingChunker.start(RATE);
    expect(feed(c, seconds(31), loud)).toEqual([]);
    const out = feed(c, seconds(1), quiet);
    expect(out.length).toBe(1);
    expect(out[0]!.length / RATE).toBeGreaterThan(30);
    expect(out[0]!.length / RATE).toBeLessThan(33);
  });
  it('30초 전의 짧은 쉼에서는 자르지 않는다', () => {
    const c = MeetingChunker.start(RATE);
    expect([...feed(c, seconds(10), loud), ...feed(c, seconds(1), quiet), ...feed(c, seconds(10), loud)]).toEqual([]);
  });
  it('45초가 되면 말하는 중이어도 자른다', () => {
    const c = MeetingChunker.start(RATE);
    const out = feed(c, seconds(46), loud);
    expect(out.length).toBe(1);
    expect(out[0]!.length / RATE).toBeLessThanOrEqual(45.2);
  });
  it('flush 는 남은 말을 돌려주고, 말이 거의 없던 조각은 버린다', () => {
    const c = MeetingChunker.start(RATE);
    feed(c, seconds(5), loud);
    expect(c.flush()?.length).toBeGreaterThan(4 * RATE);
    expect(c.flush()).toBeNull();
    feed(c, 2, loud);
    feed(c, seconds(3), quiet);
    expect(c.flush()).toBeNull();
  });
});
