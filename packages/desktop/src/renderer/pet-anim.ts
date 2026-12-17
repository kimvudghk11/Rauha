import { FRAME } from './characters.js';

/**
 * 바탕화면 델피의 움직임 프레임. 캐릭터 그림(격자 5장)을 늘이고 눌러서 8장·16장짜리 동작을 만든다.
 * 그림 데이터는 건드리지 않으므로 모든 캐릭터·테마가 같은 동작을 한다. 그림과 상관없는 순수 계산이다.
 */
export interface PetFrame {
  /** 위로 올라간 칸 수(음수가 위) */
  readonly dy: number;
  /** 몸통을 늘인(+) 또는 누른(-) 칸 수. 발은 바닥에 붙어 있고 머리가 움직인다 */
  readonly stretch: number;
  /** 위쪽을 기울인 칸 수(음수는 왼쪽, 양수는 오른쪽. 그림이 왼쪽을 볼 때 기준) */
  readonly lean: number;
  /** 보는 방향을 뒤집을지 */
  readonly flip: boolean;
  /** 쓸 얼굴 프레임(FRAME) */
  readonly face: number;
}

export type PetClipId = 'walk' | 'stretch' | 'hop' | 'wave' | 'look';
export type PetClip = readonly PetFrame[];

const I = FRAME.idle;
const B = FRAME.blink;
const H = FRAME.happy;

/** 표 여러 줄(칸마다 같은 길이)을 프레임 배열로 묶는다 */
function clip(dy: readonly number[], stretch: readonly number[], lean: readonly number[], flip: readonly number[], face: readonly number[]): PetClip {
  return dy.map((y, i) => ({ dy: y, stretch: stretch[i]!, lean: lean[i]!, flip: flip[i] === 1, face: face[i]! }));
}

export const PET_CLIPS: Readonly<Record<PetClipId, PetClip>> = {
  // 걷기 8장: 발 닿음(눌림) → 떠오름 → 뻗음 → 내려옴을 두 번(몸은 기울이지 않는다)
  walk: clip(
    [0, -1, -1, 0, 0, -1, -1, 0],
    [-1, 0, 1, 0, -1, 0, 1, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [I, I, I, I, I, I, I, I],
  ),
  // 기지개 16장: 웅크렸다가 발끝으로 서서 쭉 늘어나고, 눈을 감은 채 버티다 풀린다
  stretch: clip(
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, -1, -1, 0, 1, 2, 3, 3, 3, 3, 2, 1, 0, -1, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [I, I, I, I, I, B, B, B, B, B, B, I, I, I, I, I],
  ),
  // 폴짝 16장: 웅크림 → 도약 → 정점 → 착지 눌림 → 털어냄
  hop: clip(
    [0, 0, 0, -1, -2, -3, -3, -3, -2, -1, 0, 0, 0, 0, 0, 0],
    [0, -1, -1, 1, 1, 1, 0, 0, 0, 0, -1, -1, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [I, I, I, H, H, H, H, H, H, H, H, I, I, I, I, I],
  ),
  // 손 흔들기 16장: 좌우로 몸을 기울이며 신나게 인사
  wave: clip(
    [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, -1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [I, H, H, H, H, H, H, H, H, H, H, H, H, H, I, I],
  ),
  // 두리번 8장: 반대쪽을 보고, 되돌아보고, 눈을 한 번 깜빡
  look: clip(
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 1, 1, 1, 0, -1, 0],
    [0, 0, 1, 1, 1, 1, 0, 0],
    [I, I, I, I, I, B, I, I],
  ),
};

/** 쉬는 동안 가끔 하는 몸짓 */
export const GESTURES: readonly PetClipId[] = ['stretch', 'hop', 'wave', 'look'];

/** 다음 몸짓까지 걸음 수(한 걸음 120ms): 약 3~9초 */
export const gestureDelay = (rand: () => number): number => 25 + Math.floor(rand() * 50);

export const pickGesture = (rand: () => number): PetClipId => GESTURES[Math.min(GESTURES.length - 1, Math.floor(rand() * GESTURES.length))]!;

/** 걸음 수에 맞는 프레임(끝나면 처음으로 돈다) */
export const frameAt = (c: PetClip, step: number): PetFrame => c[((step % c.length) + c.length) % c.length]!;

/** 늘이고 누를 줄: 머리·발 줄을 뺀 안쪽에서 색이 가장 적은 줄(눈·입·볼이 없는 밋밋한 줄). 같으면 아래쪽 */
function plainRow(rows: readonly string[]): number {
  let best = Math.min(1, rows.length - 1);
  let fewest = Infinity;
  for (let i = 1; i < rows.length - 1; i += 1) {
    const colors = new Set(rows[i]!.replaceAll('.', '')).size;
    if (colors <= fewest) {
      best = i;
      fewest = colors;
    }
  }
  return best;
}

/** 그림 격자에 늘이기·눌리기와 기울이기를 적용한다. 늘이면 줄이 늘고, 누르면 줄이 줄어든다(너비는 그대로) */
export function shapeRows(rows: readonly string[], f: Pick<PetFrame, 'stretch' | 'lean'>): string[] {
  const out = [...rows];
  // 얼굴 줄이 아닌 밋밋한 줄을 복제(늘임)하거나 지운다(누름). 머리·발 모양은 그대로 둔다
  const at = plainRow(rows);
  if (f.stretch > 0) for (let i = 0; i < f.stretch; i += 1) out.splice(at, 0, rows[at]!);
  else for (let i = 0; i < -f.stretch && out.length > 2; i += 1) out.splice(at, 1);
  if (f.lean === 0) return out;
  const last = Math.max(1, out.length - 1);
  return out.map((row, r) => {
    // 밀려 나가는 칸이 빈 칸일 때만 민다: 몸 가장자리 픽셀이 잘리지 않는다
    const room = (f.lean > 0 ? /\.*$/ : /^\.*/).exec(row)![0].length;
    const n = Math.min(room, Math.round(Math.abs(f.lean) * ((last - r) / last)));
    if (n === 0) return row;
    return f.lean > 0 ? '.'.repeat(n) + row.slice(0, row.length - n) : row.slice(n) + '.'.repeat(n);
  });
}
