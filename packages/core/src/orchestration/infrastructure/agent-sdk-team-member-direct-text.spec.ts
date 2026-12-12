import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { RoleSettingsDto } from '../application/dto/role-settings.dto.js';
import type { MemberRole } from '../domain/member-role.js';
import { SecretPolicy } from '../domain/secret-policy.js';
import type { PromptLibrary } from './prompt-library.js';

const seen: Options[] = [];
let reply: { result: string; structured_output?: unknown } = { result: '' };

vi.mock('@anthropic-ai/claude-agent-sdk', async (importOriginal) => {
  const real = await importOriginal<typeof import('@anthropic-ai/claude-agent-sdk')>();
  return {
    ...real,
    query: ({ options }: { options: Options }) => {
      seen.push(options);
      return (async function* () {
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
});

describe('지배인 답의 모양', () => {
  it('지배인은 구조화 출력 없이 마지막 글을 그대로 답으로 받는다(구조화 출력 도구를 부르는 턴 하나가 요청마다 맥락 전체를 다시 읽었다)', async () => {
    reply = { result: '## 결과\n고쳤어요.' };
    const r = await member().run(call('direct'));
    expect(seen[0]!.outputFormat).toBeUndefined();
    expect(r.output).toEqual({ answer: '## 결과\n고쳤어요.' });
    expect(r.error).toBeNull();
  });

  it('지배인의 마지막 글이 비어 있으면 답이 없는 것으로 본다', async () => {
    reply = { result: '  ' };
    const r = await member().run(call('direct'));
    expect(r.output).toBeNull();
  });

  it('다른 팀원은 지금처럼 정해 둔 모양(구조화 출력)으로 받는다', async () => {
    reply = { result: '', structured_output: { ok: true } };
    const r = await member().run(call('implementer'));
    expect(seen[0]!.outputFormat).toEqual({ type: 'json_schema', schema: { type: 'object' } });
    expect(r.output).toEqual({ ok: true });
  });
});
