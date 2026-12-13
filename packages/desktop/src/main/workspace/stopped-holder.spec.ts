import { describe, expect, it } from 'vitest';
import { ReleaseWaits } from './stopped-holder.js';

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('ReleaseWaits', () => {
  it('원래 폴더를 잡은 작업이 판에서 이미 멈췄으면 그 작업이 자리를 놓을 때까지 기다린다', async () => {
    const waits = ReleaseWaits.create();
    waits.hold('a');
    let done = false;
    const waiting = waits.untilStoppedLeaves('a', () => true, 1000).then(() => (done = true));
    await tick();
    expect(done).toBe(false);
    waits.left('a');
    await waiting;
    expect(done).toBe(true);
  });

  it('잡은 작업이 아직 일하는 중이면 기다리지 않는다(두 번째 작업은 worktree 로)', async () => {
    const waits = ReleaseWaits.create();
    waits.hold('a');
    await expect(waits.untilStoppedLeaves('a', () => false, 1000)).resolves.toBeUndefined();
  });

  it('잡은 작업이 없으면 바로 간다', async () => {
    await expect(ReleaseWaits.create().untilStoppedLeaves(null, () => true, 1000)).resolves.toBeUndefined();
  });

  it('멈춘 작업이 끝내 놓지 않아도 정한 시간 뒤에는 간다', async () => {
    const waits = ReleaseWaits.create();
    waits.hold('a');
    const started = Date.now();
    await waits.untilStoppedLeaves('a', () => true, 30);
    expect(Date.now() - started).toBeGreaterThanOrEqual(25);
  });
});
