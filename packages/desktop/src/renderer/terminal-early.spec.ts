import { describe, expect, it } from 'vitest';
import { EARLY_CAP, EarlyOutput } from './terminal-early.js';

describe('EarlyOutput', () => {
  it('탭이 생기기 전에 온 출력을 순서대로 담았다가 탭이 생기면 한 번 내준다', () => {
    const e = EarlyOutput.start();
    e.hold('a', 'one');
    e.hold('a', 'two');
    expect(e.take('a')).toEqual(['one', 'two']);
    expect(e.take('a')).toEqual([]);
  });

  it('한 id 에 담는 양은 상한까지만이다', () => {
    const e = EarlyOutput.start();
    e.hold('a', 'x'.repeat(EARLY_CAP));
    e.hold('a', 'more');
    expect(e.take('a')).toEqual(['x'.repeat(EARLY_CAP)]);
  });

  it('닫은 탭의 늦은 출력은 담지 않는다(꺼낼 탭이 없어 계속 쌓였다)', () => {
    const e = EarlyOutput.start();
    e.closed('a');
    e.hold('a', 'late');
    expect(e.size).toBe(0);
  });

  it('탭 없이 끝난 id 는 담아 둔 출력을 버린다', () => {
    const e = EarlyOutput.start();
    e.hold('a', 'orphan');
    e.ended('a');
    expect(e.size).toBe(0);
    e.hold('a', 'after');
    expect(e.size).toBe(0);
  });
});
