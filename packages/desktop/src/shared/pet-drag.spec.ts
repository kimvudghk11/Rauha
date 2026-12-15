import { describe, expect, it } from 'vitest';
import { DRAG_START_PX, isDragMove, passesMouseThrough } from './pet-drag.js';

describe('델피 끌기와 클릭 구분', () => {
  it('거의 움직이지 않으면 클릭이다', () => {
    expect(isDragMove({ x: 10, y: 10 }, { x: 11, y: 12 })).toBe(false);
  });

  it('기준 거리 이상 움직이면 끌기다', () => {
    expect(isDragMove({ x: 0, y: 0 }, { x: DRAG_START_PX, y: 0 })).toBe(true);
    expect(isDragMove({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(true);
  });
});

describe('델피 창이 마우스를 바탕화면으로 흘려보내는 때', () => {
  it('델피 위가 아니고 끌고 있지도 않으면 흘려보낸다', () => {
    expect(passesMouseThrough(false, false)).toBe(true);
  });

  it('끌고 있는 동안에는 커서가 창 밖으로 나가도 흘려보내지 않는다(놓는 신호를 놓치지 않게)', () => {
    expect(passesMouseThrough(false, true)).toBe(false);
  });

  it('델피 위에 있으면 클릭을 받는다', () => {
    expect(passesMouseThrough(true, false)).toBe(false);
  });
});
