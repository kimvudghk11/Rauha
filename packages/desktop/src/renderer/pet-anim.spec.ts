import { describe, expect, it } from 'vitest';
import { characterSprite, CHARACTER_ROLES } from './characters.js';
import { frameAt, gestureDelay, GESTURES, pickGesture, PET_CLIPS, shapeRows } from './pet-anim.js';

const ROWS = ['..AA..', '.ABBA.', 'ABCCBA', 'ABCCBA', '.A..A.'];

describe('PET_CLIPS', () => {
  it('걷기와 두리번은 8장, 기지개·폴짝·손 흔들기는 16장이다', () => {
    expect(PET_CLIPS.walk).toHaveLength(8);
    expect(PET_CLIPS.look).toHaveLength(8);
    expect(PET_CLIPS.stretch).toHaveLength(16);
    expect(PET_CLIPS.hop).toHaveLength(16);
    expect(PET_CLIPS.wave).toHaveLength(16);
  });

  it('모든 프레임은 5장짜리 얼굴 안에 있고 머리가 캔버스 위로 넘치지 않는다(늘임+올라감 4칸 이하)', () => {
    for (const c of Object.values(PET_CLIPS)) {
      for (const f of c) {
        expect(f.face).toBeGreaterThanOrEqual(0);
        expect(f.face).toBeLessThan(5);
        expect(Math.max(0, f.stretch) - f.dy).toBeLessThanOrEqual(5);
        expect(f.dy).toBeLessThanOrEqual(0);
      }
    }
  });

  it('걷는 동안 몸은 기울지 않고 위아래로만 움직인다', () => {
    expect(PET_CLIPS.walk.every((f) => f.lean === 0)).toBe(true);
  });

  it('폴짝은 바닥에서 시작해 정점에서 3칸 뜨고 다시 바닥으로 내려온다', () => {
    const ys = PET_CLIPS.hop.map((f) => f.dy);
    expect(ys[0]).toBe(0);
    expect(Math.min(...ys)).toBe(-3);
    expect(ys[15]).toBe(0);
  });

  it('기지개는 시작과 끝이 같은 모양이라 이어 붙여도 튀지 않는다', () => {
    expect(PET_CLIPS.stretch[0]!.stretch).toBe(0);
    expect(PET_CLIPS.stretch[15]!.stretch).toBe(0);
  });
});

describe('frameAt', () => {
  it('끝나면 처음으로 돈다', () => {
    expect(frameAt(PET_CLIPS.walk, 8)).toBe(PET_CLIPS.walk[0]);
    expect(frameAt(PET_CLIPS.walk, 11)).toBe(PET_CLIPS.walk[3]);
  });
});

describe('shapeRows', () => {
  it('아무것도 안 바꾸면 그대로다', () => {
    expect(shapeRows(ROWS, { stretch: 0, lean: 0 })).toEqual(ROWS);
  });

  it('늘이면 줄이 늘고 눌리면 줄이 준다. 너비는 그대로다', () => {
    expect(shapeRows(ROWS, { stretch: 2, lean: 0 })).toHaveLength(7);
    const pressed = shapeRows(ROWS, { stretch: -1, lean: 0 });
    expect(pressed).toHaveLength(4);
    expect(new Set(pressed.map((r) => r.length))).toEqual(new Set([6]));
  });

  it('머리 줄과 발 줄은 늘이고 눌러도 그대로다', () => {
    for (const s of [-1, 3]) {
      const out = shapeRows(ROWS, { stretch: s, lean: 0 });
      expect(out[0]).toBe(ROWS[0]);
      expect(out[out.length - 1]).toBe(ROWS[4]);
    }
  });

  it('기울이면 위쪽만 밀리고 발 줄은 그대로다', () => {
    const left = shapeRows(ROWS, { stretch: 0, lean: -1 });
    expect(left[0]).toBe('.AA...');
    expect(left[4]).toBe(ROWS[4]);
    const right = shapeRows(ROWS, { stretch: 0, lean: 1 });
    expect(right[0]).toBe('...AA.');
  });

  it('늘이고 누르는 줄은 눈·입이 있는 줄이 아니라 색이 가장 적은 밋밋한 줄이다', () => {
    const rows = ['..AA..', 'ABBBBA', 'ABCDCA', 'ABEEBA', '.A..A.'];
    expect(shapeRows(rows, { stretch: 1, lean: 0 })).toEqual(['..AA..', 'ABBBBA', 'ABBBBA', 'ABCDCA', 'ABEEBA', '.A..A.']);
    expect(shapeRows(rows, { stretch: -1, lean: 0 })).toEqual(['..AA..', 'ABCDCA', 'ABEEBA', '.A..A.']);
  });

  it('기울일 때 몸 가장자리 픽셀은 잘리지 않는다', () => {
    const out = shapeRows(['AAAA', 'AAAA', 'AAAA'], { stretch: 0, lean: -2 });
    expect(out).toEqual(['AAAA', 'AAAA', 'AAAA']);
  });

  it('줄이 너무 적으면 더 누르지 않는다', () => {
    expect(shapeRows(['A', 'B'], { stretch: -3, lean: 0 })).toHaveLength(2);
  });

  it('모든 캐릭터의 모든 프레임에 모든 동작을 적용해도 너비가 유지된다', () => {
    for (const role of CHARACTER_ROLES) {
      const s = characterSprite(role);
      for (const c of Object.values(PET_CLIPS)) {
        for (const f of c) {
          const out = shapeRows(s.frames[f.face]!, f);
          expect(new Set(out.map((r) => r.length))).toEqual(new Set([s.frames[0]![0]!.length]));
        }
      }
    }
  });
});

describe('몸짓 고르기', () => {
  it('난수가 어디에 떨어져도 정해진 몸짓 중 하나다', () => {
    for (const r of [0, 0.24, 0.5, 0.99, 1]) expect(GESTURES).toContain(pickGesture(() => r));
  });

  it('다음 몸짓까지 3~9초(25~74걸음)다', () => {
    expect(gestureDelay(() => 0)).toBe(25);
    expect(gestureDelay(() => 0.999)).toBe(74);
  });
});
