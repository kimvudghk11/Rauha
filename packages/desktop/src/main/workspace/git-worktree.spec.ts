import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addWorktree, cleanupLeftovers, finishWorktree, isRepoTop, jobBranch } from './git-worktree.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function repo() {
  const base = mkdtempSync(join(tmpdir(), 'rauha-wt-'));
  dirs.push(base);
  const root = join(base, 'app');
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' }).toString();
  git('config', 'user.email', 't@t.t');
  git('config', 'user.name', 't');
  writeFileSync(join(root, 'a.ts'), 'one\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  return { base, root, git };
}

describe('git worktree', () => {
  it('저장소 맨 위 폴더만 "저장소"로 본다(저장소 안의 하위 폴더나 여러 레포를 담은 상위 폴더는 아니다)', async () => {
    const { base, root } = repo();
    const { mkdirSync } = await import('node:fs');
    mkdirSync(join(root, 'sub'));
    expect(await isRepoTop(root)).toBe(true);
    expect(await isRepoTop(join(root, 'sub'))).toBe(false);
    expect(await isRepoTop(base)).toBe(false);
  });

  it('작업 브랜치 이름은 작업 id 앞 8자로 만든다', () => {
    expect(jobBranch('1234abcd-ef56-7890')).toBe('rauha/job-1234abcd');
  });

  it('worktree에서 고친 내용은 작업 브랜치에 남기고 폴더는 지우며 원래 폴더는 그대로다', async () => {
    const r = repo();
    const wt = join(r.base, 'wt', 'job1');
    await addWorktree(r.root, wt);
    expect(existsSync(join(wt, 'a.ts'))).toBe(true);
    writeFileSync(join(wt, 'a.ts'), 'two\n');
    const branch = await finishWorktree(r.root, wt, 'job-1111-aaaa', '고침');
    expect(branch).toBe('rauha/job-job1111a');
    expect(existsSync(wt)).toBe(false);
    expect(r.git('show', `${branch}:a.ts`)).toBe('two\n');
    expect(r.git('rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe('main');
    expect(r.git('worktree', 'list')).not.toContain('job1');
  });

  it('작업 브랜치 커밋 제목은 요청 글자를 지우지 않고 공백만 하나로 줄인다(2026-12-13 실측: "docs/dev-setup" 이 "doc /dev- etup" 이 됐다)', async () => {
    const r = repo();
    const wt = join(r.base, 'wt', 'job3');
    await addWorktree(r.root, wt);
    writeFileSync(join(wt, 'a.ts'), 'three\n');
    const branch = await finishWorktree(r.root, wt, 'job-3333-cccc', 'docs/dev-setup.md   만들기\nsss');
    expect(r.git('log', '-1', '--format=%s', branch!).trim()).toContain('docs/dev-setup.md 만들기 sss');
  });

  it('바뀐 게 없으면 브랜치를 남기지 않고 폴더만 지운다', async () => {
    const r = repo();
    const wt = join(r.base, 'wt', 'job2');
    await addWorktree(r.root, wt);
    expect(await finishWorktree(r.root, wt, 'zzzz0000', '읽기만')).toBeNull();
    expect(existsSync(wt)).toBe(false);
    expect(r.git('branch', '--list', 'rauha/*').trim()).toBe('');
  });

  it('앱을 다시 켰을 때 남은 worktree를 치우고 바뀐 내용은 브랜치로 남긴다', async () => {
    const r = repo();
    const root = join(r.base, 'wt');
    const wt = join(root, 'leftover1');
    await addWorktree(r.root, wt);
    writeFileSync(join(wt, 'b.ts'), 'new\n');
    expect(await cleanupLeftovers(root)).toBe(1);
    expect(existsSync(wt)).toBe(false);
    expect(r.git('branch', '--list', 'rauha/*')).toContain('rauha/job-leftover');
  });

  it('남은 게 없거나 폴더가 없으면 0이다', async () => {
    expect(await cleanupLeftovers(join(tmpdir(), 'rauha-없는-폴더'))).toBe(0);
  });

  it('이 레포의 기존 브랜치·커밋 방식(feature/ 하이픈, feat: 한국어)을 따라 남긴다', async () => {
    const r = repo();
    for (const [b, m] of [['feature/add-cart', 'feat: 장바구니 추가'], ['feature/fix-login', 'fix: 로그인 오류'], ['feature/coupon-page', 'feat: 쿠폰 화면']] as const) {
      r.git('checkout', '-q', '-b', b);
      writeFileSync(join(r.root, `${b.replace('/', '-')}.txt`), 'x');
      r.git('add', '.');
      r.git('commit', '-q', '-m', m);
    }
    r.git('checkout', '-q', 'main');
    const wt = join(r.base, 'wt-style');
    await addWorktree(r.root, wt);
    writeFileSync(join(wt, 'a.ts'), 'changed\n');
    const branch = await finishWorktree(r.root, wt, 'zzzz1111-aaaa', '쿠폰 목록 추가');
    expect(branch).toBe('feature/쿠폰-목록-추가');
    expect(r.git('log', '-1', '--format=%s', branch!).trim()).toBe('feat: 쿠폰 목록 추가');
  });

  it('같은 이름의 브랜치가 이미 있으면 번호를 붙여 겹치지 않게 한다', async () => {
    const r = repo();
    for (const b of ['feature/a', 'feature/b', 'feature/c']) {
      r.git('checkout', '-q', '-b', b);
      writeFileSync(join(r.root, b.replace('/', '-')), 'x');
      r.git('add', '.');
      r.git('commit', '-q', '-m', 'work ' + b);
    }
    r.git('checkout', '-q', 'main');
    r.git('branch', 'feature/same-name');
    const wt = join(r.base, 'wt-dup');
    await addWorktree(r.root, wt);
    writeFileSync(join(wt, 'a.ts'), 'changed\n');
    expect(await finishWorktree(r.root, wt, 'yyyy2222-aaaa', 'same name')).toBe('feature/same-name-2');
  });
});
