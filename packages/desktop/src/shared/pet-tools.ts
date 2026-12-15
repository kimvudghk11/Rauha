/** 바탕화면 델피 우클릭의 "탭 바로가기": 탭 열기와 되돌릴 수 있는 가벼운 조작(Docker 컨테이너 시작·정지·재시작)만 */

export const PET_TABS: readonly { readonly tab: string; readonly label: string }[] = [
  { tab: 'chat', label: '채팅' },
  { tab: 'todo', label: '할 일' },
  { tab: 'git', label: 'Git' },
  { tab: 'docker', label: 'Docker' },
  { tab: 'db', label: 'DB' },
  { tab: 'code', label: '코드' },
];

/** 메뉴에 보일 컨테이너 수(넘으면 Docker 탭에서) */
export const PET_CONTAINER_MAX = 8;

export type ContainerAction = 'start' | 'stop' | 'restart';

export interface PetContainerItem {
  readonly id: string;
  readonly label: string;
  readonly actions: readonly ContainerAction[];
}

export type PetDocker =
  | { readonly kind: 'ok'; readonly containers: readonly { readonly id: string; readonly name: string; readonly state: string; readonly canStart: boolean; readonly canStop: boolean }[] }
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'slow' };

export interface PetDockerMenu {
  readonly summary: string;
  readonly items: readonly PetContainerItem[];
  readonly more: number;
}

/** Docker 상태 한 줄과 컨테이너별 조작. 도는 것을 먼저 보인다 */
export function petDockerMenu(docker: PetDocker): PetDockerMenu {
  if (docker.kind === 'slow') return { summary: 'Docker: 확인 중…', items: [], more: 0 };
  if (docker.kind === 'failed') return { summary: `Docker: ${docker.reason}`, items: [], more: 0 };
  const list = [...docker.containers].sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running'));
  const running = list.filter((c) => c.state === 'running').length;
  const items = list.slice(0, PET_CONTAINER_MAX).map((c) => ({
    id: c.id,
    label: `${c.state === 'running' ? '● ' : '○ '}${c.name}`,
    actions: [...(c.canStart ? (['start'] as const) : []), ...(c.canStop ? (['stop', 'restart'] as const) : [])],
  }));
  return { summary: `Docker: 실행 중 ${running} / 전체 ${list.length}`, items, more: Math.max(0, list.length - PET_CONTAINER_MAX) };
}

export const ACTION_LABEL: Readonly<Record<ContainerAction, string>> = { start: '시작', stop: '정지', restart: '재시작' };
