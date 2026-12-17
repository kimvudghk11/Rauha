/**
 * 바탕화면 델피 창: 카페 지배인 모습의 델피를 그리고, 마이크 소리를 말 덩어리로 잘라 main 에 보낸다.
 * 받아쓰기·호출어 판단은 main 이 한다. 이 화면은 그리기·소리 받기·소리 내어 말하기만.
 */
import type { PetBridge, PetView } from '../shared/desk-pet-ipc.js';
import { SpeechGate, toSixteenK } from '../shared/voice/speech-gate.js';
import { isDragMove } from '../shared/pet-drag.js';
import { CHARACTER_ROLES, spriteFor, useCharacterSet, type CharacterRole, type CharacterState } from './characters.js';
import { paintShapedRows, pixelArt } from './pixel-art.js';
import { frameAt, gestureDelay, pickGesture, PET_CLIPS, shapeRows, type PetClipId, type PetFrame } from './pet-anim.js';

declare global {
  interface Window {
    readonly pet: PetBridge;
  }
}

const SCALE = 5;
const CANVAS = { width: 240, height: 110 } as const;
const DEFAULT_ROLE: CharacterRole = 'intake';
const isRole = (r: string): r is CharacterRole => (CHARACTER_ROLES as readonly string[]).includes(r);

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const bubble = document.getElementById('bubble') as HTMLDivElement;
const micDot = document.getElementById('mic') as HTMLDivElement;
canvas.width = CANVAS.width;
canvas.height = CANVAS.height;
const ctx = canvas.getContext('2d')!;
ctx.imageSmoothingEnabled = false;

let view: PetView = { mode: 'pause', facing: 'left', bubble: null, thinking: false, mic: 'off', characterSet: 'ocean', role: DEFAULT_ROLE };
let role: CharacterRole = DEFAULT_ROLE;
let cw = 0;
let ch = 0;
let cellX = 0;
let cellY = 0;
let tick = 0;

/** 테마와 역할이 바뀌면 그 캐릭터 크기에 맞춰 선 자리를 다시 잡는다 */
function applyLook(next: PetView): void {
  useCharacterSet(next.characterSet);
  role = isRole(next.role) ? next.role : DEFAULT_ROLE;
  const size = pixelArt.size(role);
  cw = size.w;
  ch = size.h;
  cellX = Math.floor((CANVAS.width / SCALE - cw) / 2);
  cellY = CANVAS.height / SCALE - ch - 1;
}
applyLook(view);

function stateOf(v: PetView): CharacterState {
  if (v.mode === 'held' || v.mode === 'grumble') return 'stuck';
  if (v.thinking) return 'think';
  switch (v.mode) {
    case 'listen':
      return 'wait';
    case 'work':
      return 'work';
    case 'cheer':
      return 'done';
    case 'nap':
      return 'rest';
    default:
      return 'idle';
  }
}

/** 쉬는 동안 가끔 하는 몸짓: 시작한 걸음과 다음 몸짓의 걸음 */
let gesture: { id: PetClipId; from: number } | null = null;
let nextGesture = gestureDelay(Math.random);

/** 지금 그릴 움직임 프레임(없으면 null: 기존 그림 그대로). 걷기는 8장, 몸짓은 8장·16장이다 */
function currentFrame(): PetFrame | null {
  if (view.mode === 'roam' && !view.thinking) {
    if (gesture !== null) nextGesture = tick + gestureDelay(Math.random);
    gesture = null;
    return frameAt(PET_CLIPS.walk, tick);
  }
  if (view.mode !== 'pause' || view.thinking || view.bubble !== null) {
    // 몸짓이 끊기면 다음 몸짓까지 다시 기다린다(쉬는 상태로 돌아오자마자 또 움직이지 않게)
    if (gesture !== null) nextGesture = tick + gestureDelay(Math.random);
    gesture = null;
    return null;
  }
  if (gesture === null && tick >= nextGesture) gesture = { id: pickGesture(Math.random), from: tick };
  if (gesture === null) return null;
  const c = PET_CLIPS[gesture.id];
  if (tick - gesture.from >= c.length) {
    gesture = null;
    nextGesture = tick + gestureDelay(Math.random);
    return null;
  }
  return c[tick - gesture.from]!;
}

function draw(): void {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const facingRight = view.facing === 'right';
  const f = currentFrame();
  if (f === null) {
    pixelArt.draw(ctx, role, stateOf(view), tick, { x: cellX, y: cellY, scale: SCALE, flip: facingRight, seed: 0 });
    return;
  }
  const sprite = spriteFor(role);
  const rows = shapeRows(sprite.frames[f.face] ?? sprite.frames[0]!, f);
  // 발은 바닥(cellY + ch)에 붙고, 늘면 머리가 위로, 누르면 아래로 간다
  paintShapedRows(ctx, sprite, rows, cellX, cellY + ch - rows.length + f.dy, cellY + ch, -f.dy, SCALE, facingRight !== f.flip);
}

setInterval(() => {
  tick += 1;
  draw();
}, 120);

// ── 마우스: 델피·말풍선 위에서만 클릭을 받고, 나머지는 뒤의 바탕화면으로 지나간다 ──
let hovering = false;
function overDelfi(x: number, y: number): boolean {
  const top = canvas.offsetTop + (cellY - 1) * SCALE;
  const left = (cellX - 1) * SCALE;
  if (x >= left && x <= left + (cw + 2) * SCALE && y >= top && y <= top + (ch + 3) * SCALE) return true;
  if (bubble.hidden) return false;
  const r = bubble.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
let press: { x: number; y: number } | null = null;
let dragging = false;
window.addEventListener('mousemove', (e) => {
  if (press !== null && !dragging && isDragMove(press, { x: e.clientX, y: e.clientY })) {
    dragging = true;
    window.pet.dragStart();
  }
  if (dragging && (e.buttons & 1) === 0) {
    dragging = false;
    press = null;
    window.pet.dragEnd();
  }
  if (dragging) return;
  const on = overDelfi(e.clientX, e.clientY);
  if (on === hovering) return;
  hovering = on;
  document.body.style.cursor = on ? 'pointer' : 'default';
  window.pet.hover(on);
});
window.addEventListener('mouseleave', () => {
  if (!hovering) return;
  hovering = false;
  window.pet.hover(false);
});
window.addEventListener('mousedown', (e) => {
  if (e.button === 0 && overDelfi(e.clientX, e.clientY)) press = { x: e.clientX, y: e.clientY };
});
window.addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  const wasDragging = dragging;
  const wasPress = press !== null;
  press = null;
  dragging = false;
  if (wasDragging) window.pet.dragEnd();
  else if (wasPress && overDelfi(e.clientX, e.clientY)) window.pet.click();
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (overDelfi(e.clientX, e.clientY)) window.pet.menu();
});

// ── 마이크 ──
let mic: { stop(): void } | null = null;

async function openMic(): Promise<{ stop(): void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
  const audio = new AudioContext();
  const source = audio.createMediaStreamSource(stream);
  // ScriptProcessor 는 오래된 방식이지만 파일 하나로 끝나서(CSP·worklet 파일 없이) 여기서는 이것으로 충분하다
  const proc = audio.createScriptProcessor(2048, 1, 1);
  const mute = audio.createGain();
  mute.gain.value = 0;
  const gate = SpeechGate.start(audio.sampleRate);
  proc.onaudioprocess = (e) => {
    const seg = gate.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    micDot.dataset['voice'] = gate.inSpeech ? '1' : '0';
    if (seg !== null) window.pet.sendSegment(toSixteenK(seg, audio.sampleRate));
  };
  source.connect(proc);
  proc.connect(mute);
  mute.connect(audio.destination);
  return {
    stop() {
      proc.disconnect();
      source.disconnect();
      for (const t of stream.getTracks()) t.stop();
      void audio.close();
    },
  };
}

function syncMic(want: boolean): void {
  if (want && mic === null) {
    mic = { stop() {} };
    openMic().then(
      (m) => {
        if (view.mic === 'off') m.stop();
        else mic = m;
      },
      (error: unknown) => {
        mic = null;
        window.pet.micFailed(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      },
    );
  } else if (!want && mic !== null) {
    mic.stop();
    mic = null;
  }
}

window.pet.onView((next) => {
  if (next.characterSet !== view.characterSet || next.role !== view.role) applyLook(next);
  view = next;
  bubble.hidden = next.bubble === null;
  if (next.bubble !== null) bubble.textContent = next.bubble;
  micDot.hidden = next.mic === 'off';
  micDot.dataset['state'] = next.mic;
  syncMic(next.mic !== 'off');
  draw();
});

draw();
