/**
 * 실제 모델로 "요청 하나에 세션을 몇 % 쓰나"를 잰다. 앱과 같은 세션 구성(composeSession)으로,
 * 한 대화 안에서 차례로 묻고(앱처럼 차례마다 저장된 대화로 세션을 되살린다) 차례마다 앞뒤 세션 사용률을 읽는다.
 * 기준 레포는 주어진 레포를 임시 폴더에 복제한 것(진짜 레포의 기억·지식·대화에 섞이지 않게). 파일을 쓰는 요청은 넣지 않는다.
 * 쓰는 법: node packages/desktop/scripts/session-bench.mjs <레포 폴더> [차례 id …]
 * 켜 둔 플러그인 목록은 PATH 의 claude 로 읽는다(다른 실행 파일은 RAUHA_BENCH_CLAUDE)
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { PluginReach, PromptLibrary, readPlanUsage, type TurnOutcome } from '@rauha/core';
import { configSkillFolder, processPluginCli } from '../src/main/plugins/plugin-ipc.js';
import { PluginService } from '../src/main/plugins/plugin-service.js';
import { composeSession, profileResolver } from '../src/main/team/compose.js';

// RAUHA_BENCH_PLUGINS=1: 요청에 스킬·플러그인을 부르지 않아도 플러그인을 붙여 잰다(끈 것과 비교용)
if (process.env['RAUHA_BENCH_PLUGINS'] === '1') (PluginReach as unknown as { asked: () => boolean }).asked = () => true;

interface Turn {
  readonly id: string;
  readonly text: string;
  readonly depth?: 'deep';
}

/** 사용자가 세션을 많이 쓴다고 했던 종류들(같은 대화 안에서 차례로) */
const TURNS: readonly Turn[] = [
  { id: 'hello', text: 'ㅎㅇ' },
  { id: 'light', text: 'REST랑 GraphQL 차이가 뭐야?' },
  { id: 'deep', text: 'ChatSession 클래스는 어디서 만들어지고 누가 handle 을 불러?' },
  { id: 'follow', text: '그럼 그 클래스 테스트 파일은 어디 있고 몇 개 정도야?' },
  { id: 'deeper', text: '그럼 그 클래스 테스트 파일은 어디 있고 몇 개 정도야?', depth: 'deep' },
  { id: 'arch', text: '이 레포 패키지들(core·cli·desktop)을 모노레포로 계속 갈지, 레포를 나눌지 어떻게 구성하는 게 좋을까?' },
  // 태스크(구현 일): bench-fixture.mjs 로 만든 예제 레포에서. 명시해서 골라야만 돈다(파일을 쓴다 — 임시 복제본에만)
  { id: 'task', text: 'docs/SPEC.md 3.2절 쿠폰 규칙대로 src/cart.js 에 applyCoupon(cart, coupon) 을 추가해줘' },
];
const OPT_IN = new Set(['task']);

const usageEnv = (): Record<string, string> => Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && e[0] !== 'ELECTRON_RUN_AS_NODE' && !e[0].startsWith('CLAUDECODE')));

async function percent(): Promise<number | null> {
  // 막 끝난 호출이 한도에 반영되도록 잠깐 기다렸다 읽는다
  await new Promise((r) => setTimeout(r, 4000));
  return (await readPlanUsage(usageEnv()).catch(() => null))?.session?.percent ?? null;
}

async function main(): Promise<void> {
  const [, , repoArg, ...only] = process.argv;
  if (repoArg === undefined) throw new Error('레포 폴더를 주세요');
  const home = homedir();
  const keyRoot = join(mkdtempSync(join(tmpdir(), 'rauha-bench-')), basename(repoArg));
  execFileSync('git', ['clone', '-q', '--depth', '50', repoArg, keyRoot]);
  const prompts = await PromptLibrary.load(join(__dirname, '..', '..', '..', 'prompts'));
  const profileFor = await profileResolver(home, null);
  // 앱처럼 켜 둔 플러그인을 넘긴다(넘기지 않으면 플러그인이 늘 빠진 채로 잰다)
  const accountEnv = async () => ({ ...(process.env as Record<string, string>), ...profileFor(keyRoot).agentEnv(home) });
  const pluginService = new PluginService({ cli: processPluginCli({ env: accountEnv, executable: () => process.env['RAUHA_BENCH_CLAUDE'] ?? 'claude' }), skills: configSkillFolder({ env: accountEnv, trash: async () => undefined }) });
  await pluginService.refresh();
  console.log(`플러그인 ${pluginService.loads().length}개`);
  const picked = only.length > 0 ? TURNS.filter((t) => only.includes(t.id)) : TURNS.filter((t) => !OPT_IN.has(t.id));
  const rows: string[] = [];
  const out = join(tmpdir(), 'rauha-bench', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(out, { recursive: true });
  // 팀원 호출 하나마다 역할·모델·토큰을 남긴다(어느 호출이 세션을 먹는지 보려고)
  const callLog = join(out, 'calls.jsonl');
  process.env['RAUHA_CALL_LOG'] = callLog;
  const steps: string[] = [];
  // 앱처럼 차례(일)마다 팀 세션을 새로 만든다: 끝나면 기억 DB 를 닫고, 앞 대화는 저장된 대화 파일로 이어진다
  const fresh = () =>
    composeSession(
      // 앱처럼 지배인(direct)으로 잰다. RAUHA_BENCH_DIRECT=0: 예전 router·answerer 구성
      { home, prompts, profileFor, plan: () => null, plugins: () => pluginService.loads(), ...(process.env['RAUHA_BENCH_DIRECT'] === '0' ? {} : { direct: true }) },
      keyRoot,
      {
        progress: { step: (line: string) => void steps.push(line) } as never,
        ask: async () => ({ kind: 'deny', note: 'bench: 묻는 동작은 하지 않는다' }),
        user: { interactive: false, choose: async () => 0, confirmFact: async () => ({ kind: 'unsure' }), pickPast: async () => null } as never,
        signal: new AbortController().signal,
      },
      keyRoot,
    );
  let before = await percent();
  for (const t of picked) {
    steps.length = 0;
    appendFileSync(callLog, `${JSON.stringify({ turn: t.id, text: t.text })}\n`, 'utf8');
    const session = fresh();
    const started = Date.now();
    let outcome: TurnOutcome | null = null;
    let error = '';
    try {
      outcome = await session.handle(t.text, t.depth);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    const after = await percent();
    const spent = before === null || after === null ? '모름' : `${Math.max(0, after - before)}%`;
    const answer = outcome === null ? error : outcome.kind === 'answer' ? outcome.answer : outcome.kind === 'notice' ? outcome.message : JSON.stringify(outcome).slice(0, 3000);
    const tools = outcome !== null && 'tools' in outcome && Array.isArray((outcome as { tools?: unknown }).tools) ? (outcome as { tools: { name: string; count: number }[] }).tools.map((x) => `${x.name}×${x.count}`).join(' ') : '';
    const calls = steps.filter((s) => s.includes('작업 중')).length;
    rows.push(`| ${t.id} | ${spent} | ${seconds}s | ${outcome?.kind ?? 'error'} | ${calls} | ${tools} |`);
    writeFileSync(join(out, `${t.id}.md`), `# ${t.text}\n\n세션 ${spent} · ${seconds}s · ${outcome?.kind ?? 'error'} · 도구 ${tools}\n\n## 진행\n${steps.map((l) => `- ${l}`).join('\n')}\n\n## 답\n${answer}\n`);
    console.log(rows.at(-1));
    before = after;
  }
  const table = ['| 차례 | 세션 | 시간 | 종류 | 팀원 호출 | 도구 |', '| --- | --- | --- | --- | --- | --- |', ...rows].join('\n');
  writeFileSync(join(out, 'README.md'), `# 세션 사용 재기 (${basename(repoArg)})\n\n${table}\n`);
  console.log(`\n${table}\n\n기록: ${out}`);
}

void main().then(
  () => process.exit(0),
  (e: unknown) => {
    console.error(e);
    process.exit(1);
  },
);
