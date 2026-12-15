import { describe, expect, it } from 'vitest';
import { isQuickChannel, quickJob } from './quick-panel.js';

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

  it('빠른 창 통로는 quick: 으로 시작하는 것뿐이다', () => {
    expect(isQuickChannel('quick:answer')).toBe(true);
    expect(isQuickChannel('approval:answer')).toBe(false);
  });
});
