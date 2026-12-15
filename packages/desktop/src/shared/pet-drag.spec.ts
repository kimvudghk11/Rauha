import { describe, expect, it } from 'vitest';
import { DRAG_START_PX, isDragMove } from './pet-drag.js';

describe('델피 끌기와 클릭 구분', () => {
  it('거의 움직이지 않으면 클릭이다', () => {
    expect(isDragMove({ x: 10, y: 10 }, { x: 11, y: 12 })).toBe(false);
  });

  it('기준 거리 이상 움직이면 끌기다', () => {
    expect(isDragMove({ x: 0, y: 0 }, { x: DRAG_START_PX, y: 0 })).toBe(true);
    expect(isDragMove({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(true);
  });
});
