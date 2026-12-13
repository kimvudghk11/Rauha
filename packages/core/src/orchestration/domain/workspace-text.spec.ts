import { describe, expect, it } from 'vitest';
import { WorkspaceText, type RepoState } from './workspace-text.js';

const state = (name: string, more: Partial<RepoState> = {}): RepoState => ({ name, root: `E:/w/${name}`, branch: 'main', upstream: 'origin/main', ahead: 0, behind: 0, changed: [], stashes: 0, branches: [], ...more });

describe('작업 공간 도구 글', () => {
  it('상태: 할 것이 있는 저장소는 자세히, 깨끗한 저장소는 이름만 모아 빠짐없이 보인다', () => {
    const text = WorkspaceText.status([state('shop', { ahead: 2, changed: [' M src/a.ts'] }), state('admin'), state('blog')]);
    expect(text).toContain('저장소 3개 상태');
    expect(text).toContain('push 안 한 커밋 2개, 커밋 안 한 파일 1개');
    expect(text).toContain('  M src/a.ts');
    expect(text).toContain('깨끗한 저장소 2개(push·pull·커밋할 것 없음): admin, blog');
  });

  it('상태: 커밋 안 한 파일이 많으면 앞의 것만 보이고 몇 개 더 있는지 적는다', () => {
    const changed = Array.from({ length: 25 }, (_, i) => `?? f${i}`);
    expect(WorkspaceText.status([state('a', { changed })])).toContain('…(5개 더)');
  });

  it('검색: 저장소/경로:줄 로 보이고, 넘치면 넘친 줄 수와 좁히는 법을 적는다', () => {
    const hits = Array.from({ length: 3 }, (_, i) => ({ repo: i === 2 ? 'b' : 'a', path: 'src/x.ts', line: i + 1, text: `  refund(${i})` }));
    const text = WorkspaceText.hits('refund', hits, 5, 2);
    expect(text).toContain('저장소 5개 중 2개에서 3줄 찾음(a, b)');
    expect(text).toContain('a/src/x.ts:1: refund(0)');
    expect(text).toContain('…(1줄 더 있음');
  });

  it('검색: 못 찾으면 몇 개 저장소에서 찾았는지 알린다', () => {
    expect(WorkspaceText.hits('zzz', [], 4, 100)).toBe('저장소 4개에서 "zzz"을(를) 찾지 못했어요.');
  });

  it('검색: 글자 그대로 찾다 못 찾았는데 정규식처럼 보이면 regex: true 로 다시 찾으라고 알린다(2026-12-13 실측: "a|b" 를 글자 그대로 찾아 "못 찾음"만 받고 폴더가 막혔다고 오해했다)', () => {
    expect(WorkspaceText.hits('addPath|runFolder', [], 1, 100, { literal: true })).toContain('regex: true');
    expect(WorkspaceText.hits('addPath|runFolder', [], 1, 100, { literal: false })).not.toContain('regex: true');
    expect(WorkspaceText.hits('addPath', [], 1, 100, { literal: true })).not.toContain('regex: true');
  });

  it('CI: 저장소별 실행과, GitHub 이 아닌 저장소·로그인 없음을 적는다', () => {
    const text = WorkspaceText.ci([{ repo: 'shop', id: 7, workflow: 'ci', title: '결제', branch: 'main', sha: 'abcdef123', verdict: 'failure', startedAt: '2026-11-18 10:00', url: '' }], ['local-only'], false);
    expect(text).toContain('- ✗ failure #7 ci · main · abcdef1');
    expect(text).toContain('GitHub 저장소가 아니라 보지 못함: local-only');
    expect(text).toContain('로그인이 없어');
  });

  it('의존성: 파일별로 런타임·개발을 세어 보이고, 이름으로 거르면 그 의존성을 쓰는 레포만 남는다', () => {
    const manifests = [
      { repo: 'shop', path: 'package.json', kind: 'npm', deps: [{ name: 'axios', version: '^1.6.0', dev: false }, { name: 'vitest', version: '^3.0.0', dev: true }] },
      { repo: 'admin', path: 'go.mod', kind: 'go', deps: [{ name: 'github.com/gin-gonic/gin', version: 'v1.9.1', dev: false }] },
    ];
    const all = WorkspaceText.dependencies(manifests, 3);
    expect(all).toContain('■ shop/package.json (npm) 런타임 1개 · 개발 1개');
    expect(all).toContain('- vitest ^3.0.0 (dev)');
    const axios = WorkspaceText.dependencies(manifests, 3, 'AXIOS');
    expect(axios).toContain('- axios ^1.6.0');
    expect(axios).not.toContain('admin');
    expect(WorkspaceText.dependencies(manifests, 3, 'lodash')).toBe('저장소 3개 어디에도 "lodash"이(가) 든 의존성이 없어요.');
  });

  it('스프레드시트: 탭으로 나눈 줄과, 숫자 열은 rauha 가 직접 더한 합계(₩·쉼표·원 처리, 숫자 아닌 칸은 빼고 센다)', () => {
    const text = WorkspaceText.spreadsheet('cost.xlsx', [{ name: '10월', rows: [['항목', '금액', '메모'], ['AWS', '₩120,000', 'x'], ['도메인', '15,000원', 'y'], ['카드 수수료', '확인 중', 'z']] }]);
    expect(text).toContain('■ cost.xlsx › 10월 (4줄 × 3칸)');
    expect(text).toContain('AWS\t₩120,000\tx');
    expect(text).toContain('- 금액: 합계 135,000 (숫자 2개, 숫자 아닌 칸 1개 뺌)');
    expect(text).not.toContain('- 메모: 합계');
  });

  it('스프레드시트: 줄이 많으면 앞부분만 싣되 합계는 모든 줄로 낸다', () => {
    const rows = [['n'], ...Array.from({ length: 250 }, () => ['1'])];
    const text = WorkspaceText.spreadsheet('a.csv', [{ name: 'a.csv', rows }]);
    expect(text).toContain('…(51줄 더 있음');
    expect(text).toContain('- n: 합계 250');
  });

  it('커밋 보기: 길면 앞부분만 싣고 줄인 양을 적는다', () => {
    expect(WorkspaceText.commit('a', 'x'.repeat(13_000))).toContain('1000자 생략');
  });
});
