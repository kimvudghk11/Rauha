import { describe, expect, it } from 'vitest';
import { PET_CONTAINER_MAX, petDockerMenu } from './pet-tools.js';

const c = (name: string, state: string, canStart: boolean, canStop: boolean) => ({ id: `id-${name}`, name, state, canStart, canStop });

describe('델피 우클릭 Docker 메뉴', () => {
  it('실행 중인 컨테이너를 먼저 보이고, 할 수 있는 조작만 단다', () => {
    const m = petDockerMenu({ kind: 'ok', containers: [c('db', 'exited', true, false), c('api', 'running', false, true)] });
    expect(m.summary).toBe('Docker: 실행 중 1 / 전체 2');
    expect(m.items).toEqual([
      { id: 'id-api', label: '● api', actions: ['stop', 'restart'] },
      { id: 'id-db', label: '○ db', actions: ['start'] },
    ]);
  });

  it('많으면 앞의 몇 개만 보이고 나머지 수를 알린다', () => {
    const many = Array.from({ length: PET_CONTAINER_MAX + 3 }, (_, i) => c(`c${i}`, 'exited', true, false));
    const m = petDockerMenu({ kind: 'ok', containers: many });
    expect(m.items).toHaveLength(PET_CONTAINER_MAX);
    expect(m.more).toBe(3);
  });

  it('Docker 를 못 읽거나 늦으면 이유 한 줄만 보이고 조작은 없다', () => {
    expect(petDockerMenu({ kind: 'failed', reason: 'Docker engine is not running' })).toEqual({ summary: 'Docker: Docker engine is not running', items: [], more: 0 });
    expect(petDockerMenu({ kind: 'slow' }).items).toEqual([]);
  });
});
