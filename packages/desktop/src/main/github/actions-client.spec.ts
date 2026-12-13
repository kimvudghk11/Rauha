import { describe, expect, it } from 'vitest';
import { GithubRepo } from '../../shared/gh-actions.js';
import { GithubActionsClient } from './actions-client.js';

const repo = GithubRepo.fromRemote('https://github.com/me/app.git')!;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('GithubActionsClient 로그', () => {
  it('GitHub CLI 로그인이 없으면 공개 저장소의 실패 주석(파일:줄·메시지)을 로그 대신 준다', async () => {
    const asked: string[] = [];
    const client = GithubActionsClient.create({
      fetch: async (u) => (asked.push(String(u)), json([{ path: 'src/a.spec.ts', start_line: 3, annotation_level: 'failure', message: 'expected 1 to be 2' }])),
      ghToken: async () => null,
      userAgent: 't',
    });
    const log = await client.log(repo, 77);
    expect(asked).toEqual(['https://api.github.com/repos/me/app/check-runs/77/annotations?per_page=50']);
    expect(log).toEqual({ lines: [{ text: 'src/a.spec.ts:3 expected 1 to be 2', error: true }], needsLogin: false });
  });

  it('주석도 못 읽으면(비공개 저장소 등) 로그인이 필요하다고 알린다', async () => {
    const client = GithubActionsClient.create({ fetch: async () => json({ message: 'Not Found' }, 404), ghToken: async () => null, userAgent: 't' });
    expect(await client.log(repo, 77)).toEqual({ lines: [], needsLogin: true });
  });
});
