import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { RoleSettingsDto } from '../application/dto/role-settings.dto.js';
import type { MemberRole } from '../domain/member-role.js';
import { SecretPolicy } from '../domain/secret-policy.js';
import type { PromptLibrary } from './prompt-library.js';

const seen: Options[] = [];
let reply: { result: string; structured_output?: unknown; is_error?: boolean } = { result: '' };
/** 결과 앞에 흘려보낼 세션 메시지(팀원 넘김·결과) */
let script: unknown[] = [];

vi.mock('@anthropic-ai/claude-agent-sdk', async (importOriginal) => {
  const real = await importOriginal<typeof import('@anthropic-ai/claude-agent-sdk')>();
  return {
    ...real,
    query: ({ options }: { options: Options }) => {
      seen.push(options);
      return (async function* () {
        yield* script;
        yield { type: 'result', subtype: 'success', ...reply, duration_ms: 1, total_cost_usd: 0, num_turns: 1, modelUsage: {}, permission_denials: [], session_id: 's' };
      })();
    },
  };
});

const { AgentSdkTeamMember } = await import('./agent-sdk-team-member.js');

const prompts = { system: () => 'SYSTEM', dbGuide: () => '' } as unknown as PromptLibrary;
const member = () => new AgentSdkTeamMember({ cwd: '/repo', env: {}, prompts, ask: async () => ({ kind: 'deny', note: null }), secrets: SecretPolicy.defaults(), secretFiles: () => [] });
const call = (role: MemberRole) => ({ role, setting: RoleSettingsDto.defaults().get(role), userMessage: 'go', outputSchema: { type: 'object' }, canWrite: () => true });

beforeEach(() => {
  seen.length = 0;
  script = [];
  reply = { result: '' };
});

const handOff = (id: string, role: string) => ({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: role, description: '맡김' } }] } });
const writeBy = (parent: string, path: string) => ({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'tool_use', id: `w-${parent}`, name: 'Write', input: { file_path: path, content: '...' } }] } });
const returned = (id: string, text: string) => ({
  // 실측(2026-12-12): 지배인에게 돌아온 결과 메시지에는 parent_tool_use_id 가 아예 없다
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text }, { type: 'text', text: 'agentId: a1 (use SendMessage to continue)\n<usage>total_tokens: 10</usage>' }] }] },
});

describe('이어 붙일 대화 크기', () => {
  it('턴마다 더한 값이 아니라 마지막 턴의 맥락 크기를 알린다(누적 값으로 재면 보통 크기 대화도 상한을 넘어 대화를 버렸다)', async () => {
    const turn = (n: number) => ({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: '...' }], usage: { input_tokens: 10, cache_creation_input_tokens: 1000 * n, cache_read_input_tokens: 20_000 * n } } });
    const sub = { type: 'assistant', parent_tool_use_id: 't1', message: { content: [], usage: { input_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 90_000 } } };
    script = [turn(1), sub, turn(2)];
    reply = { result: '끝' };
    const r = await member().run(call('direct'));
    expect(r.contextTokens).toBe(10 + 2000 + 40_000);
  });
});

describe('팀원 보고를 답으로', () => {
  it('지배인이 보고 자리 표시만 쓰면 그 팀원 보고가 답이 되고 답한 사람은 그 팀원이다(같은 글을 두 번 생성하지 않게)', async () => {
    script = [handOff('t1', 'writer'), returned('t1', '# 이번 주 회고\n본문')];
    reply = { result: '<report from="writer"/>' };
    const r = await member().run(call('direct'));
    expect(r.output).toEqual({ answer: '# 이번 주 회고\n본문', by: 'writer' });
  });

  it('문서 팀원이 파일로 저장하고 보고에 파일 표시만 쓰면 rauha 가 그 파일 내용을 보여 준다(글을 파일과 보고에 두 번 쓰지 않게)', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'rauha-crew-'));
    writeFileSync(join(dir, 'retro.md'), '# 회고 파일 본문', 'utf8');
    script = [handOff('t1', 'writer'), writeBy('t1', join(dir, 'retro.md')), returned('t1', '저장했어요.\n\n<file path="retro.md"/>')];
    reply = { result: '<report from="writer"/>' };
    const m = new AgentSdkTeamMember({ cwd: dir, env: {}, prompts, ask: async () => ({ kind: 'deny', note: null }), secrets: SecretPolicy.defaults(), secretFiles: () => [] });
    const r = await m.run(call('direct'));
    expect(r.output).toEqual({ answer: '저장했어요.\n\n# 회고 파일 본문', by: 'writer' });
  });

  it('SDK 가 보고에 두른 머리말과 줄마다 넣은 들여쓰기를 떼고 보고 본문만 쓴다', async () => {
    // 실측(2026-12-12) 모양: 머리말 + 두 칸 들여쓴 보고 + 같은 블록 끝의 agentId·<usage> 꼬리
    const framed = '[Subagent hand-back] The text below is the final report of a subagent. The report follows:\n  # 회고\n  \n  ```ts\n    const a = 1;\n  ```\nagentId: a83e27d41eecb4283\n<usage>subagent_tokens: 19066\ntool_uses: 2</usage>';
    script = [handOff('t1', 'writer'), returned('t1', framed)];
    reply = { result: '<report from="writer"/>' };
    const r = await member().run(call('direct'));
    expect(r.output).toEqual({ answer: '# 회고\n\n```ts\n  const a = 1;\n```', by: 'writer' });
  });

  it('머리말 없이 온 보고도 끝의 agentId·<usage> 꼬리만 떼고 본문은 남긴다', async () => {
    script = [handOff('t1', 'writer'), returned('t1', '# 글\n본문\nagentId: x1\n<usage>tool_uses: 1</usage>')];
    reply = { result: '<report from="writer"/>' };
    const r = await member().run(call('direct'));
    expect(r.output).toEqual({ answer: '# 글\n본문', by: 'writer' });
  });

  it('팀원이 쓰지 않은 파일 표시는 내용을 붙이지 않고 경로만 남긴다(아무 파일이나 읽어 보이지 않게)', async () => {
    script = [handOff('t1', 'writer'), returned('t1', '<file path="../secret.md"/>')];
    reply = { result: '<report from="writer"/>' };
    const r = await member().run(call('direct'));
    expect(r.output).toEqual({ answer: '`../secret.md`', by: 'writer' });
  });
});

describe('지배인 답의 모양', () => {
  it('지배인은 구조화 출력 없이 마지막 글을 그대로 답으로 받는다(구조화 출력 도구를 부르는 턴 하나가 요청마다 맥락 전체를 다시 읽었다)', async () => {
    reply = { result: '## 결과\n고쳤어요.' };
    const r = await member().run(call('direct'));
    expect(seen[0]!.outputFormat).toBeUndefined();
    expect(r.output).toEqual({ answer: '## 결과\n고쳤어요.', by: null });
    expect(r.error).toBeNull();
  });

  it('지배인의 마지막 글이 비어 있으면 답이 없는 것으로 본다', async () => {
    reply = { result: '  ' };
    const r = await member().run(call('direct'));
    expect(r.output).toBeNull();
  });

  it('로그인이 풀려 SDK 가 오류 표시(is_error)를 단 결과를 주면 그 글을 답으로 쓰지 않고 로그인 막힘으로 알린다(영어 오류 문장이 답 카드에 나갔다)', async () => {
    // 실측(2026-12-12): subtype 은 success 인데 is_error 가 true 이고 result 에 오류 문장이 든다
    reply = { result: 'Failed to authenticate: OAuth session expired and could not be refreshed', is_error: true };
    const r = await member().run(call('direct'));
    expect(r.output).toBeNull();
    expect(r.error).toContain('Failed to authenticate');
    expect(r.blocked?.reason).toBe('login');
  });

  it('다른 팀원은 지금처럼 정해 둔 모양(구조화 출력)으로 받는다', async () => {
    reply = { result: '', structured_output: { ok: true } };
    const r = await member().run(call('implementer'));
    expect(seen[0]!.outputFormat).toEqual({ type: 'json_schema', schema: { type: 'object' } });
    expect(r.output).toEqual({ ok: true });
  });
});
