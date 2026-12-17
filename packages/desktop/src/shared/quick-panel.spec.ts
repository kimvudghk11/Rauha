import { describe, expect, it } from 'vitest';
import { clampQuickSize, isQuickChannel, keepsQuickOpen, placeQuick, quickAvatar, quickChat, quickJob } from './quick-panel.js';

const job = (id: string, status: 'queued' | 'running' | 'waiting' | 'done' | 'stopped', extra: Partial<{ lastLine: string; result: string; stopReason: string; request: string }> = {}) => ({
  id,
  request: extra.request ?? `요청 ${id}`,
  status,
  lastLine: extra.lastLine ?? null,
  result: extra.result ?? null,
  stopReason: extra.stopReason ?? null,
});

describe('델피 빠른 창에 보일 일', () => {
  it('도는 일이 있으면 그 일의 마지막 줄을 보인다', () => {
    expect(quickJob([job('a', 'done', { result: '끝' }), job('b', 'running', { lastLine: '테스트 중' })], 'a')).toEqual({ id: 'b', request: '요청 b', live: true, line: '테스트 중' });
  });

  it('도는 일이 없으면 델피가 맡은 일의 결과를, 그것도 없으면 가장 최근 일을 보인다', () => {
    const jobs = [job('a', 'done', { result: '결과 A' }), job('b', 'stopped', { stopReason: '한도' })];
    expect(quickJob(jobs, 'a')?.line).toBe('결과 A');
    expect(quickJob(jobs, null)?.line).toBe('한도');
    expect(quickJob([], null)).toBeNull();
  });

  it('긴 글은 한 줄로 줄인다', () => {
    const line = quickJob([job('a', 'done', { result: `${'가'.repeat(300)}\n\n끝` })], null)!.line;
    expect(line.length).toBe(160);
    expect(line.endsWith('…')).toBe(true);
  });

  it('대화창 답은 600자를 넘어도 마크다운이 끊기지 않게 4000자까지 남긴다', () => {
    const t = (result: string) => ({ ...job('a', 'done', { result }), queuedAt: '2026-12-17T00:00:00Z', thread: null, inTask: true });
    expect(quickChat([t('가'.repeat(3000))], null).messages[0]!.reply.length).toBe(3000);
    const cut = quickChat([t('가'.repeat(5000))], null).messages[0]!.reply;
    expect(cut.length).toBe(4000);
    expect(cut.endsWith('…')).toBe(true);
  });

  it('빠른 창 통로는 quick: 으로 시작하는 것뿐이다', () => {
    expect(isQuickChannel('quick:answer')).toBe(true);
    expect(isQuickChannel('approval:answer')).toBe(false);
  });
});

const turn = (id: string, at: string, status: 'running' | 'done' | 'stopped', thread: string | null = null, inTask = false, extra: Partial<{ lastLine: string; result: string }> = {}) => ({
  ...job(id, status, extra),
  queuedAt: at,
  thread,
  inTask,
});

describe('델피 우클릭 대화창에 보일 대화', () => {
  const jobs = [
    turn('a', '01', 'done', null, false, { result: '요약했어요' }),
    turn('b', '02', 'running', null, false, { lastLine: 'README 읽는 중' }),
    turn('c', '03', 'done', 'b', true, { result: '태스크 안 답' }),
    turn('d', '04', 'done', 'a', false, { result: 'Main 답장' }),
  ];

  it('Main 은 rauha 채팅 Main 처럼 태스크 안에서 이어 물은 것까지 모두 시간 순으로 보인다', () => {
    const chat = quickChat(jobs, null);
    expect(chat.messages.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(chat.messages[1]).toMatchObject({ me: '요청 b', reply: 'README 읽는 중', live: true });
    expect(chat.title).toBe('Main');
  });

  it('세션을 고르면 그 태스크와 태스크 안에서 이어 물은 것만 보이고, 보낼 곳은 그 세션의 마지막 일이다', () => {
    const chat = quickChat(jobs, 'b');
    expect(chat.messages.map((m) => m.id)).toEqual(['b', 'c']);
    expect(chat.session).toBe('b');
    expect(chat.replyTo).toBe('c');
    expect(quickChat(jobs, null).replyTo).toBeNull();
  });

  it('세션 목록은 처음 태스크만 최근 것부터, 도는 일 개수를 센다', () => {
    const chat = quickChat(jobs, null);
    expect(chat.sessions.map((s) => s.id)).toEqual(['b', 'a']);
    expect(chat.sessions[0]!.live).toBe(true);
    expect(chat.live).toBe(1);
  });

  it('없어진 세션을 고르고 있으면 Main 으로 돌아가고, 대화는 최근 여섯 개만', () => {
    expect(quickChat(jobs, 'zz').session).toBeNull();
    const many = Array.from({ length: 9 }, (_, i) => turn(`m${i}`, `1${i}`, 'done'));
    expect(quickChat(many, null).messages.map((m) => m.id)).toEqual(['m3', 'm4', 'm5', 'm6', 'm7', 'm8']);
  });
});

describe('대화창 자리: 델피가 화면 어디 있느냐에 따라 위·아래·왼쪽·오른쪽', () => {
  const area = { x: 0, y: 0, width: 1440, height: 900 };
  const size = { width: 392, height: 560 };
  const pet = (x: number, y: number) => ({ x, y, width: 120, height: 140 });

  it('아래쪽에 있으면 위로, 가운데 맞춰 띄운다', () => {
    expect(placeQuick(pet(700, 740), area, size)).toEqual({ side: 'above', x: 564, y: 172 });
  });

  it('위쪽에 있으면 아래로 띄운다', () => {
    expect(placeQuick(pet(700, 20), area, size)).toMatchObject({ side: 'below', y: 168 });
  });

  it('위아래 다 자리가 없으면 넓은 옆으로(오른쪽 끝이면 왼쪽, 왼쪽 끝이면 오른쪽)', () => {
    expect(placeQuick(pet(1300, 380), area, size)).toMatchObject({ side: 'left', x: 900 });
    expect(placeQuick(pet(10, 380), area, size)).toMatchObject({ side: 'right', x: 138 });
  });

  it('두 번째 모니터(왼쪽에 붙어 좌표가 음수)에서도 그 화면 안에 뜬다', () => {
    const left = { x: -1280, y: 0, width: 1280, height: 800 };
    const p = placeQuick({ x: -150, y: 650, width: 120, height: 140 }, left, size);
    expect(p.side).toBe('above');
    expect(p.x).toBeGreaterThanOrEqual(-1280);
    expect(p.x + size.width).toBeLessThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
  });

  it('화면 밖으로 나가지 않는다', () => {
    const p = placeQuick(pet(1400, 760), area, size);
    expect(p.x + size.width).toBeLessThanOrEqual(1440);
    const q = placeQuick(pet(1300, 380), area, size);
    expect(q.y).toBeGreaterThanOrEqual(0);
    expect(q.y + size.height).toBeLessThanOrEqual(900);
  });
});

describe('대화창 프로필 그림', () => {
  it('고른 게 없으면 이 테마의 바탕화면 캐릭터, 그것도 없으면 지배인', () => {
    expect(quickAvatar(null, 'cafe', 'tester')).toEqual({ set: 'cafe', role: 'tester', image: null });
    expect(quickAvatar(null, 'cafe', undefined)).toEqual({ set: 'cafe', role: 'intake', image: null });
  });
  it('캐릭터를 고르면 그 캐릭터(이름도 그 캐릭터), 그림을 올렸으면 그 그림에 이름은 바탕화면 캐릭터', () => {
    expect(quickAvatar('writer', 'cafe', 'tester')).toEqual({ set: 'cafe', role: 'writer', image: null });
    expect(quickAvatar('data:image/png;base64,AA==', 'cafe', 'tester')).toEqual({ set: 'cafe', role: 'tester', image: 'data:image/png;base64,AA==' });
  });
});

describe('대화창 크기 조절(clampQuickSize)', () => {
  const area = { width: 1000, height: 800 };
  it('범위 안이면 그대로, 작으면 최소로, 크면 화면 크기로 맞춘다', () => {
    expect(clampQuickSize(500, 600, area)).toEqual({ width: 500, height: 600 });
    expect(clampQuickSize(100, 100, area)).toEqual({ width: 320, height: 300 });
    expect(clampQuickSize(5000, 5000, area)).toEqual({ width: 1000, height: 800 });
  });
  it('0 이하·숫자가 아니면 자동 크기(null)', () => {
    expect(clampQuickSize(0, 0, area)).toBeNull();
    expect(clampQuickSize(NaN, 400, area)).toBeNull();
    expect(clampQuickSize('400', 400, area)).toBeNull();
  });
  it('화면이 최소보다 작아도 최소 크기는 지킨다', () => {
    expect(clampQuickSize(900, 900, { width: 200, height: 200 })).toEqual({ width: 320, height: 300 });
  });
});

describe('대화창 고정(pin)', () => {
  it('고정한 대화창은 포커스를 잃어도 닫지 않는다', () => {
    expect(keepsQuickOpen(true, 'chat')).toBe(true);
  });
  it('고정하지 않았으면 닫는다', () => {
    expect(keepsQuickOpen(false, 'chat')).toBe(false);
  });
  it('고정은 대화창에만 적용한다(홈·할 일·메모는 늘 닫힌다)', () => {
    expect(keepsQuickOpen(true, 'home')).toBe(false);
    expect(keepsQuickOpen(true, 'todo')).toBe(false);
    expect(keepsQuickOpen(true, 'memo')).toBe(false);
    expect(keepsQuickOpen(true, undefined)).toBe(false);
  });
  it('작은 창으로 접은 대화창은 고정하지 않아도 포커스를 잃어도 닫지 않는다', () => {
    expect(keepsQuickOpen(false, 'chat', true)).toBe(true);
  });
  it('접기도 대화창에만 적용한다', () => {
    expect(keepsQuickOpen(false, 'home', true)).toBe(false);
    expect(keepsQuickOpen(false, 'todo', true)).toBe(false);
    expect(keepsQuickOpen(false, undefined, true)).toBe(false);
  });
  it('접지도 고정하지도 않았으면 닫는다', () => {
    expect(keepsQuickOpen(false, 'chat', false)).toBe(false);
  });
});
