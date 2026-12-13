import { describe, expect, it } from 'vitest';
import { Job, JobBoard } from '@rauha/core/jobs';
import { boardView, castOf, jobView, stepsOf } from './ipc.js';

const AT = '2026-11-08T00:00:00.000Z';
const job = (id = 'a', request = '결제 타임아웃 원인 찾아줘') => Job.queue({ id, request, at: AT })!;

describe('boardView', () => {
  it('작업판을 화면용 모양으로 바꾼다 — 상태 수와 상한을 담는다', () => {
    const a = job('a');
    const b = job('b', '온보딩 시안');
    const board = JobBoard.empty().add(a).add(b);
    const view = boardView(board.replace(a.start()));
    expect(view.jobs.map((j) => [j.id, j.status])).toEqual([['a', 'running'], ['b', 'queued']]);
    expect(view).toMatchObject({ running: 1, waiting: 0, queued: 1, limit: 3 });
  });

  it('멈춘 이유를 함께 보낸다', () => {
    const view = boardView(JobBoard.empty().add(job().stop('사용자가 멈춤', AT)));
    expect(view.jobs[0]?.stopReason).toBe('사용자가 멈춤');
  });

  it('일마다 세션을 쓴 한 줄을 알면 붙이고, 모르면 붙이지 않는다', () => {
    const board = JobBoard.empty().add(job('a')).add(job('b'));
    const view = boardView(board, new Map(), (id) => (id === 'a' ? 'Session: +2%' : null));
    expect(view.jobs.find((j) => j.id === 'a')?.sessionLine).toBe('Session: +2%');
    expect(view.jobs.find((j) => j.id === 'b')).not.toHaveProperty('sessionLine');
  });
});

describe('jobView', () => {
  it('팀원 기록이 없으면 방에는 팀장(Delfi)만 서 있다', () => {
    const view = jobView(job().start());
    expect(view.cast).toEqual(['intake']);
    expect(view.role).toBeNull();
    expect(view.lastLine).toBeNull();
  });

  it('팀원 보고를 그대로 답으로 썼으면 답한 팀원을 보내고, 팀장이 답했으면 보내지 않는다', () => {
    expect(jobView(job().start().withResult('# 회고', { canGoDeeper: false, knowledgeMissing: false, answeredBy: 'writer' })).answeredBy).toBe('writer');
    expect(jobView(job().start().withResult('답'))).not.toHaveProperty('answeredBy');
  });

  it('지금 일하는 팀원과 마지막 한 줄을 알린다', () => {
    const view = jobView(job().start().noted('tester', '재현 테스트 작성', AT).noted(null, '파일 3개 읽음', AT));
    expect(view.role).toBe('tester');
    expect(view.roleName).toBe('Tester');
    expect(view.lastLine).toBe('파일 3개 읽음');
  });

  it('방에 서는 캐릭터는 많아야 셋이고 같은 팀원은 한 번만 센다', () => {
    const j = job().start().noted('tester', 'a', AT).noted('implementer', 'b', AT).noted('tester', 'c', AT).noted('reviewer', 'd', AT).noted('writer', 'e', AT);
    expect(castOf(j)).toEqual(['implementer', 'reviewer', 'writer']);
  });

  it('메인 채팅 Claude(direct)는 팀장(지배인)으로 무대에 서고, 넘겨받은 팀원이 그 옆에 선다', () => {
    const j = job().start().noted('direct', '작업 중…', AT).noted('tester', '넘겨받았어요: 테스트', AT).noted(null, '테스트 · 실행: yarn test', AT).noted('direct', '테스트 받았어요', AT);
    const view = jobView(j);
    expect(view.cast).toEqual(['intake', 'tester']);
    expect(view.role).toBe('intake');
    expect(view.roleName).toBe('Lead');
    expect(view.notes.map((n) => n.role)).toEqual(['intake', 'tester', null, 'intake']);
  });

  it('메인 Claude 작업에서 팀원 줄은 지배인이 넘긴 것(fromLead)으로 표시한다, /work 흐름은 아니다', () => {
    const direct = jobView(job().start().noted('direct', '작업 중…', AT).noted('tester', 'a', AT).noted(null, 'log', AT));
    expect(direct.notes.map((n) => n.fromLead === true)).toEqual([false, true, false]);
    const team = jobView(job().start().noted('intake', '접수', AT).noted('tester', 'a', AT));
    expect(team.notes.some((n) => n.fromLead === true)).toBe(false);
  });

  it('팀원이 여럿 넘겨받아도 팀장(지배인)은 무대에서 밀려나지 않는다', () => {
    const j = job().start().noted('direct', '작업 중…', AT).noted('debugger', 'a', AT).noted('implementer', 'b', AT).noted('tester', 'c', AT);
    expect(castOf(j)).toEqual(['intake', 'implementer', 'tester']);
  });

  it('돈(달러)은 화면용 모양 어디에도 들어가지 않는다', () => {
    expect(JSON.stringify(jobView(job().start()))).not.toContain('$');
  });
});

describe('jobView 더 깊게', () => {
  it('답의 꼬리표를 화면용으로 담는다', () => {
    const view = jobView(job().start().withResult('답', { canGoDeeper: true, knowledgeMissing: false }).finish(AT));
    expect(view).toMatchObject({ canGoDeeper: true, knowledgeMissing: false });
    expect(jobView(job()).canGoDeeper).toBe(false);
  });

  it('찾아본 도구 한 줄은 있을 때만 담고 없으면 null이다', () => {
    expect(jobView(job().start().withResult('답', { canGoDeeper: false, knowledgeMissing: false, toolsLine: 'Grep 3 · Read 5' }).finish(AT)).toolsLine).toBe('Grep 3 · Read 5');
    expect(jobView(job()).toolsLine).toBeNull();
  });
});

describe('stepsOf', () => {
  it('나온 단계를 순서대로 쓰고 지금 단계만 now로 표시한다', () => {
    const j = job().start().noted('tester', 'a', AT).noted('implementer', 'b', AT);
    expect(stepsOf(j)).toEqual([{ label: 'Test', state: 'done' }, { label: 'Build', state: 'now' }]);
  });

  it('단계가 없는 역할(라우터·답변)은 막대에 넣지 않는다', () => {
    expect(stepsOf(job().start().noted('router', 'a', AT))).toEqual([]);
  });

  it('역할에 맞는 단계만 보인다: git 일은 "커밋·PR"만, 문서·운영 일에는 테스트·구현이 없다', () => {
    expect(stepsOf(job().start().noted('router', 'a', AT).noted('publisher', 'b', AT)).map((s) => s.label)).toEqual(['Commit · PR']);
    expect(stepsOf(job().start().noted('router', 'a', AT).noted('writer', 'b', AT)).map((s) => s.label)).toEqual(['Docs']);
    expect(stepsOf(job().start().noted('router', 'a', AT).noted('operator', 'b', AT)).map((s) => s.label)).toEqual(['Ops']);
  });

  it('코드 작업 뒤 커밋까지 시키면 리뷰 다음에 "커밋·PR" 단계가 붙는다', () => {
    const j = job().start().noted('intake', 'a', AT).noted('tester', 'b', AT).noted('implementer', 'c', AT).noted('reviewer', 'd', AT).noted('publisher', 'e', AT);
    expect(stepsOf(j).map((s) => s.label)).toEqual(['Intake', 'Test', 'Build', 'Review', 'Commit · PR']);
  });

  it('끝난 작업은 모든 단계가 done이다', () => {
    const done = job().start().noted('tester', 'a', AT).finish(AT);
    expect(stepsOf(done).every((s) => s.state === 'done')).toBe(true);
  });
});
