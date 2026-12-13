import { describe, expect, it } from 'vitest';
import { pickScreenSource } from './screen-capture.js';

describe('화면 찍기', () => {
  it('커서가 있는 디스플레이의 화면을 고르고, 표시가 비어 있는 단일 화면은 그것을 쓴다', () => {
    const a = { display_id: '1' };
    const b = { display_id: '2' };
    expect(pickScreenSource([a, b], 2)).toBe(b);
    expect(pickScreenSource([{ display_id: '' }], 7)).toEqual({ display_id: '' });
    expect(pickScreenSource([a, b], 9)).toBeNull();
    expect(pickScreenSource([], 1)).toBeNull();
  });
});
