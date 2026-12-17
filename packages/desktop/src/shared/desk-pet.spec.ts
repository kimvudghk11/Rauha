import { describe, expect, it } from 'vitest';
import { DELFI_LOOK, DeskPet, handsOver, INTRO_MS, lookAt, windowCoord } from './desk-pet.js';

const area = { x: 0, y: 0, width: 1920, height: 1040 };
const size = { width: 200, height: 150 };
const fixed = (v: number) => () => v;

describe('바탕화면 델피', () => {
  it('처음에는 화면 오른쪽 아래에 서서 쉰다', () => {
    const pet = DeskPet.enter(area, size, 0);
    expect(pet.mode).toBe('pause');
    expect(pet.pos.x).toBe(area.width - size.width - 40);
    expect(pet.pos.y).toBe(area.height - size.height);
  });

  it('쉬는 시간이 끝나면 화면 안의 다른 곳으로 걸어간다', () => {
    const pet = DeskPet.enter(area, size, 0).step(60_000, fixed(0.5));
    expect(pet.mode).toBe('roam');
    expect(pet.target).not.toBeNull();
  });

  it('걸어갈 곳은 화면 어디든 될 수 있어서 바닥에 붙어 있지 않다', () => {
    const pet = DeskPet.enter(area, size, 0).step(60_000, fixed(0.1));
    expect(pet.target?.y).toBeLessThan(area.height - size.height);
  });

  it('걸어갈 곳은 지금 자리에서 멀지 않다(화면 끝에서 끝으로 왔다 갔다 하지 않는다)', () => {
    for (const r of [0, 0.1, 0.5, 0.9, 1]) {
      const start = DeskPet.enter(area, size, 0);
      const pet = start.step(60_000, fixed(r));
      expect(Math.abs((pet.target?.x ?? 0) - start.pos.x)).toBeLessThanOrEqual(400);
      expect(Math.abs((pet.target?.y ?? 0) - start.pos.y)).toBeLessThanOrEqual(250);
    }
  });

  it('걷다 멈추면 한참(6초 이상) 쉰다', () => {
    const resting = DeskPet.enter(area, size, 0).step(60_000, fixed(0.5));
    let pet = resting;
    let now = 60_000;
    while (pet.mode === 'roam') {
      now += 100;
      pet = pet.step(now, fixed(0.5));
    }
    expect(pet.mode).toBe('pause');
    expect(pet.step(now + 5900, fixed(0.5)).mode).toBe('pause');
  });

  it('걸을 때는 목적지 쪽으로 조금씩 움직이고 그쪽을 본다', () => {
    let pet = DeskPet.enter(area, size, 0).step(60_000, fixed(0.1));
    const start = pet.pos;
    pet = pet.step(60_100, fixed(0.1));
    expect(pet.pos.x).toBeLessThan(start.x);
    expect(pet.facing).toBe('left');
  });

  it('한 걸음은 짧다: 주 모니터가 아닌 곳(좌표가 0 에서 시작하지 않는 화면)에서도 순간 이동하지 않는다', () => {
    const second = { x: 1920, y: -426, width: 1080, height: 1890 };
    let pet = DeskPet.enter(second, size, 0).step(60_000, fixed(0.1));
    for (let t = 60_050; t < 70_000; t += 50) {
      const before = pet.pos;
      pet = pet.step(t, fixed(0.1));
      expect(Math.hypot(pet.pos.x - before.x, pet.pos.y - before.y)).toBeLessThanOrEqual(70 * 0.05 + 0.01);
    }
  });

  it('어디로 가든 창이 화면 밖으로 나가지 않는다', () => {
    let pet = DeskPet.enter(area, size, 0);
    let now = 0;
    for (let i = 0; i < 5000; i += 1) {
      now += 100;
      pet = pet.step(now, () => (i * 0.137) % 1);
      expect(pet.pos.x).toBeGreaterThanOrEqual(area.x);
      expect(pet.pos.y).toBeGreaterThanOrEqual(area.y);
      expect(pet.pos.x + size.width).toBeLessThanOrEqual(area.x + area.width);
      expect(pet.pos.y + size.height).toBeLessThanOrEqual(area.y + area.height);
    }
  });

  it('부르면 그 자리에 멈춰 귀를 기울이고, 아무 말이 없으면 다시 쉰다', () => {
    let pet = DeskPet.enter(area, size, 0).step(60_000, fixed(0.1)).call(60_000);
    const here = pet.pos;
    pet = pet.step(61_000, fixed(0.1));
    expect(pet.mode).toBe('listen');
    expect(pet.pos).toEqual(here);
    expect(pet.step(70_000, fixed(0.5)).mode).toBe('pause');
  });

  it('일을 맡으면 일하는 동안 돌아다니지 않는다', () => {
    let pet = DeskPet.enter(area, size, 0).working(0);
    const here = pet.pos;
    for (let t = 0; t < 120_000; t += 1000) pet = pet.step(t, fixed(0.3));
    expect(pet.mode).toBe('work');
    expect(pet.pos).toEqual(here);
  });

  it('일이 모두 끝나면 잠깐 기뻐하고 다시 쉰다', () => {
    const pet = DeskPet.enter(area, size, 0).working(0).allDone(5000);
    expect(pet.mode).toBe('cheer');
    expect(pet.step(5000 + 5000, fixed(0.3)).mode).toBe('pause');
  });

  it('일하지 않을 때 일이 끝났다는 소식은 무시한다', () => {
    expect(DeskPet.enter(area, size, 0).allDone(10).mode).toBe('pause');
  });

  it('말풍선은 정한 시간 동안만 보인다', () => {
    const pet = DeskPet.enter(area, size, 0).say('네?', 0, 3000);
    expect(pet.bubble(1000)).toBe('네?');
    expect(pet.bubble(3001)).toBeNull();
  });

  it('집어 올리면 걷기를 멈추고 끌려가며, 끌려가는 자리는 화면 안으로 보정된다', () => {
    const roaming = DeskPet.enter(area, size, 0).step(60_000, fixed(0.5));
    const held = roaming.grab(60_100);
    expect(held.mode).toBe('held');
    expect(held.target).toBeNull();
    const moved = held.moveTo({ x: 500, y: 400 }, 60_150);
    expect(moved.pos).toEqual({ x: 500, y: 400 });
    expect(held.moveTo({ x: -50, y: 99_999 }, 60_150).pos).toEqual({ x: 0, y: area.height - size.height });
    expect(moved.step(70_000, fixed(0.5)).mode).toBe('held');
  });

  it('끌려가는 중이 아니면 moveTo 는 아무것도 바꾸지 않는다', () => {
    const pet = DeskPet.enter(area, size, 0);
    expect(pet.moveTo({ x: 5, y: 5 }, 10)).toBe(pet);
    expect(pet.drop(10)).toBe(pet);
  });

  it('놓으면 잠깐 찡그리다가 다시 돌아다닌다', () => {
    const dropped = DeskPet.enter(area, size, 0).grab(100).drop(200);
    expect(dropped.mode).toBe('grumble');
    expect(dropped.step(1000, fixed(0.5)).mode).toBe('grumble');
    const after = dropped.step(1800, fixed(0.5));
    expect(after.mode).toBe('roam');
    expect(after.target).not.toBeNull();
  });

  it('끌려가는 동안에는 부름·일 시작이 모습을 바꾸지 않는다', () => {
    const held = DeskPet.enter(area, size, 0).grab(100);
    expect(held.call(150).mode).toBe('held');
    expect(held.working(150).mode).toBe('held');
  });

  it('놓는 신호를 놓쳐도 오래 붙들려 있지 않는다', () => {
    const held = DeskPet.enter(area, size, 0).grab(100);
    expect(held.step(100 + 61_000, fixed(0.5)).mode).toBe('grumble');
  });

  it('화면 크기가 바뀌면 새 화면 안으로 들어온다', () => {
    const pet = DeskPet.enter(area, size, 0).within({ x: 0, y: 0, width: 800, height: 600 });
    expect(pet.pos.x + size.width).toBeLessThanOrEqual(800);
    expect(pet.pos.y + size.height).toBeLessThanOrEqual(600);
  });
});

describe('바탕화면에 나올 때 델피가 먼저 나온다', () => {
  const chosen = { characterSet: 'forest', role: 'backend' };

  it('켠 직후에는 고른 캐릭터와 상관없이 카페 지배인 델피가 나온다', () => {
    expect(lookAt(chosen, 1000, 1000)).toEqual(DELFI_LOOK);
    expect(lookAt(chosen, 1000, 1000 + INTRO_MS - 1)).toEqual(DELFI_LOOK);
  });

  it('시간이 지나면 테마에서 고른 캐릭터로 바뀐다', () => {
    expect(lookAt(chosen, 1000, 1000 + INTRO_MS)).toEqual(chosen);
  });

  it('고른 캐릭터가 델피면 바뀔 때 교대 인사를 하지 않는다', () => {
    expect(handsOver(chosen)).toBe(true);
    expect(handsOver(DELFI_LOOK)).toBe(false);
  });
});

describe('델피를 다른 모니터로', () => {
  const second = { x: 1920, y: 0, width: 1280, height: 1000 };

  it('집어 올려 다른 모니터로 끌면 그 모니터 안에서 돌아다닌다', () => {
    let pet = DeskPet.enter(area, size, 0).grab(0);
    pet = pet.moveTo({ x: 2500, y: 300 }, 10, second);
    expect(pet.area).toEqual(second);
    expect(pet.pos).toEqual({ x: 2500, y: 300 });
    pet = pet.drop(20).step(60_000, fixed(0.9));
    expect(pet.pos.x).toBeGreaterThanOrEqual(second.x);
  });

  it('끌 때 모니터를 주지 않으면 원래 모니터에 머문다', () => {
    const pet = DeskPet.enter(area, size, 0).grab(0).moveTo({ x: 5000, y: 300 }, 10);
    expect(pet.area).toEqual(area);
    expect(pet.pos.x).toBe(area.width - size.width);
  });

  it('다른 모니터로 보내면 그 모니터 오른쪽 아래에 내려 쉰다', () => {
    const pet = DeskPet.enter(area, size, 0).sentTo(second, 100);
    expect(pet.area).toEqual(second);
    expect(pet.mode).toBe('pause');
    expect(pet.pos).toEqual({ x: second.x + second.width - size.width - 40, y: second.y + second.height - size.height });
  });
});

describe('창 좌표 보정', () => {
  const above = { x: 0, y: -1080, width: 1920, height: 1080 };

  it('창 좌표로 쓸 값은 음수 0 이 아닌 0 이다(Electron setPosition 은 -0 을 못 받는다)', () => {
    expect(Object.is(windowCoord(-0.3), 0)).toBe(true);
    expect(Object.is(windowCoord(-0), 0)).toBe(true);
    expect(windowCoord(12.6)).toBe(13);
    expect(windowCoord(-5.2)).toBe(-5);
  });

  it('숫자가 아닌 좌표(NaN·Infinity)는 0 으로 보낸다', () => {
    expect(windowCoord(Number.NaN)).toBe(0);
    expect(windowCoord(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('위로 올려 둔 모니터에서 끌어도 위치는 -0 이 되지 않는다', () => {
    const pet = DeskPet.enter(area, size, 0).grab(0).moveTo({ x: 100, y: -0 }, 10, above);
    expect(Object.is(pet.pos.y, -0)).toBe(false);
  });

  it('끄는 좌표가 NaN 이어도 모니터 안 위치로 보정한다', () => {
    const pet = DeskPet.enter(area, size, 0).grab(0).moveTo({ x: Number.NaN, y: Number.NaN }, 10, above);
    expect(pet.pos).toEqual({ x: above.x, y: above.y });
  });
});
