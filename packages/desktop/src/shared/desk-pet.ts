/**
 * 바탕화면을 돌아다니는 델피(작은 투명 창)의 움직임 규칙. 화면 그리기·창 옮기기와 상관없는 순수 계산이다.
 * pos 는 창의 왼쪽 위 좌표(화면 픽셀). 상태는 메서드로만 바뀌고, 바뀔 때마다 새 값을 돌려준다.
 */
export type PetMode = 'pause' | 'roam' | 'nap' | 'listen' | 'work' | 'cheer' | 'held' | 'grumble';

export interface PetPoint {
  readonly x: number;
  readonly y: number;
}
export interface PetArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface PetSize {
  readonly width: number;
  readonly height: number;
}

/** 걷는 빠르기(초당 픽셀) */
const SPEED = 70;
/** 한 번에 움직이는 시간의 끝(창이 멈췄다 깨어나도 순간 이동하지 않게) */
const MAX_STEP_MS = 200;
const LISTEN_MS = 8000;
const CHEER_MS = 4000;
const NAP_MS = 20_000;
const NAP_CHANCE = 0.15;
/** 한 번 걸을 때 지금 자리에서 가로·세로로 갈 수 있는 가장 먼 거리(화면 끝에서 끝으로 왔다 갔다 하지 않게) */
const ROAM_X = 400;
const ROAM_Y = 250;
/** 걷다 멈추면 쉬는 시간(6~20초) */
const PAUSE_MIN_MS = 6000;
const PAUSE_SPREAD_MS = 14_000;
/** 끌려가는 채로 둘 수 있는 가장 긴 시간(놓는 신호를 놓쳐도 영영 붙들려 있지 않게) */
const HELD_MAX_MS = 60_000;
const GRUMBLE_MS = 1500;

interface Bubble {
  readonly text: string;
  readonly until: number;
}

export class DeskPet {
  private constructor(
    readonly area: PetArea,
    readonly size: PetSize,
    readonly pos: PetPoint,
    readonly target: PetPoint | null,
    readonly mode: PetMode,
    readonly facing: 'left' | 'right',
    private readonly until: number,
    private readonly at: number,
    private readonly speech: Bubble | null,
  ) {}

  /** 처음 나타날 때: 오른쪽 아래(작업표시줄 바로 위)에 서서 잠깐 쉰다 */
  static enter(area: PetArea, size: PetSize, now: number): DeskPet {
    const pos = { x: area.x + area.width - size.width - 40, y: area.y + area.height - size.height };
    return new DeskPet(area, size, clampTo(area, size, pos), null, 'pause', 'left', now + 4000, now, null);
  }

  /** 시간이 흐른 만큼 움직인다. rand 는 0~1 사이 값을 주는 함수(시험에서는 고정 값) */
  step(now: number, rand: () => number): DeskPet {
    const dt = Math.max(0, Math.min(MAX_STEP_MS, now - this.at));
    if (this.mode === 'held') return now >= this.until ? this.drop(now) : this.with({ at: now });
    if (this.mode === 'roam' && this.target !== null) return this.walk(now, dt, this.target, rand);
    if (this.timed() && now >= this.until) return this.mode === 'pause' || this.mode === 'nap' || this.mode === 'grumble' ? this.roamTo(now, rand) : this.rest(now, rand);
    return this.with({ at: now });
  }

  /** "델피~" 하고 부르면 그 자리에 멈춰 듣는다(일하는 중이어도 들어 준다) */
  call(now: number): DeskPet {
    if (this.mode === 'held') return this;
    return this.with({ mode: 'listen', target: null, until: now + LISTEN_MS, at: now });
  }

  /** 맡은 일이 있으면 그 자리에서 일 모드로 */
  working(now: number): DeskPet {
    if (this.mode === 'work' || this.mode === 'held') return this;
    return this.with({ mode: 'work', target: null, until: Number.POSITIVE_INFINITY, at: now });
  }

  /** 맡은 일이 모두 끝났을 때: 일하던 중이었으면 잠깐 기뻐한다 */
  allDone(now: number): DeskPet {
    if (this.mode !== 'work') return this;
    return this.with({ mode: 'cheer', until: now + CHEER_MS, at: now });
  }

  /** 마우스로 집어 올렸다: 걷기·낮잠을 멈추고 찡그린 채 끌려간다 */
  grab(now: number): DeskPet {
    return this.with({ mode: 'held', target: null, until: now + HELD_MAX_MS, at: now });
  }

  /** 끌려가는 동안 새 자리로(화면 안으로 보정). area 를 주면 그 모니터로 옮겨 가서 거기서 돌아다닌다 */
  moveTo(pos: PetPoint, now: number, area: PetArea = this.area): DeskPet {
    if (this.mode !== 'held') return this;
    return new DeskPet(area, this.size, clampTo(area, this.size, pos), this.target, this.mode, this.facing, this.until, now, this.speech);
  }

  /** 놓았다: 잠깐 투덜대다가(찡그림) 다시 돌아다닌다 */
  drop(now: number): DeskPet {
    if (this.mode !== 'held') return this;
    return this.with({ mode: 'grumble', target: null, until: now + GRUMBLE_MS, at: now });
  }

  /** 듣기를 그만두고 쉰다(취소·명령을 받은 뒤) */
  dismiss(now: number, rand: () => number): DeskPet {
    return this.mode === 'listen' ? this.rest(now, rand) : this;
  }

  /** 말풍선 띄우기 */
  say(text: string, now: number, ms: number): DeskPet {
    return this.with({ speech: { text, until: now + ms } });
  }

  /** 지금 보일 말풍선 글(없으면 null) */
  bubble(now: number): string | null {
    return this.speech !== null && now <= this.speech.until ? this.speech.text : null;
  }

  /** 화면 크기·모니터가 바뀌면 새 화면 안으로 */
  within(area: PetArea): DeskPet {
    const target = this.target === null ? null : clampTo(area, this.size, this.target);
    return new DeskPet(area, this.size, clampTo(area, this.size, this.pos), target, this.mode, this.facing, this.until, this.at, this.speech);
  }

  /** 다른 모니터로 보낸다: 그 모니터 오른쪽 아래에 내려서 거기서 쉰다 */
  sentTo(area: PetArea, now: number): DeskPet {
    const pos = { x: area.x + area.width - this.size.width - 40, y: area.y + area.height - this.size.height };
    return new DeskPet(area, this.size, clampTo(area, this.size, pos), null, 'pause', this.facing, now + 4000, now, this.speech);
  }

  get moving(): boolean {
    return this.mode === 'roam';
  }

  private timed(): boolean {
    return this.mode === 'pause' || this.mode === 'nap' || this.mode === 'listen' || this.mode === 'cheer' || this.mode === 'grumble';
  }

  private walk(now: number, dt: number, target: PetPoint, rand: () => number): DeskPet {
    const dx = target.x - this.pos.x;
    const dy = target.y - this.pos.y;
    const dist = Math.hypot(dx, dy);
    const reach = (SPEED * dt) / 1000;
    if (dist <= reach) return this.with({ pos: target, at: now }).rest(now, rand);
    const pos = { x: round2(this.pos.x + (dx / dist) * reach), y: round2(this.pos.y + (dy / dist) * reach) };
    return this.with({ pos: clampTo(this.area, this.size, pos), facing: Math.abs(dx) < 1 ? this.facing : dx < 0 ? 'left' : 'right', at: now });
  }

  private rest(now: number, rand: () => number): DeskPet {
    const r = rand();
    if (r < NAP_CHANCE) return this.with({ mode: 'nap', target: null, until: now + NAP_MS, at: now });
    return this.with({ mode: 'pause', target: null, until: now + PAUSE_MIN_MS + r * PAUSE_SPREAD_MS, at: now });
  }

  private roamTo(now: number, rand: () => number): DeskPet {
    const target = clampTo(this.area, this.size, {
      x: Math.round(this.pos.x + (rand() * 2 - 1) * ROAM_X),
      y: Math.round(this.pos.y + (rand() * 2 - 1) * ROAM_Y),
    });
    return this.with({ mode: 'roam', target, until: Number.POSITIVE_INFINITY, at: now, facing: target.x < this.pos.x ? 'left' : 'right' });
  }

  private with(p: Partial<{ pos: PetPoint; target: PetPoint | null; mode: PetMode; facing: 'left' | 'right'; until: number; at: number; speech: Bubble | null }>): DeskPet {
    return new DeskPet(
      this.area,
      this.size,
      p.pos ?? this.pos,
      p.target !== undefined ? p.target : this.target,
      p.mode ?? this.mode,
      p.facing ?? this.facing,
      p.until ?? this.until,
      p.at ?? this.at,
      p.speech !== undefined ? p.speech : this.speech,
    );
  }
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** 숫자가 아닌 값(NaN·Infinity)은 fallback 으로, 음수 0 은 0 으로(Electron setPosition 은 -0 을 못 받는다) */
const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback) + 0;

/** 창 좌표로 쓸 정수(NaN·Infinity 는 0, 음수 0 은 0) */
export const windowCoord = (v: number): number => finite(Math.round(v), 0);

function clampTo(area: PetArea, size: PetSize, p: PetPoint): PetPoint {
  return {
    x: finite(Math.min(Math.max(finite(p.x, area.x), area.x), area.x + Math.max(0, area.width - size.width)), area.x),
    y: finite(Math.min(Math.max(finite(p.y, area.y), area.y), area.y + Math.max(0, area.height - size.height)), area.y),
  };
}

export interface PetLook {
  readonly characterSet: string;
  readonly role: string;
}

export const DELFI_LOOK: PetLook = { characterSet: 'cafe', role: 'intake' };
export const INTRO_MS = 6000;

export const lookAt = (chosen: PetLook, shownAt: number, now: number): PetLook => (now - shownAt < INTRO_MS ? DELFI_LOOK : chosen);

export const handsOver = (chosen: PetLook): boolean => chosen.characterSet !== DELFI_LOOK.characterSet || chosen.role !== DELFI_LOOK.role;
