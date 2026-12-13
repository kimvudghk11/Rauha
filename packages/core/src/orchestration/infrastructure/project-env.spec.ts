import { describe, expect, it } from 'vitest';
import { projectEnv } from './project-env.js';

describe('projectEnv', () => {
  it('사용자 프로젝트 명령(개발 서버·검사)에는 Claude 구독 로그인 토큰을 넘기지 않는다', () => {
    const env = projectEnv({ CI: '1' }, { PATH: '/bin', CLAUDE_CODE_OAUTH_TOKEN: 'sk-ant-oat01-x', ANTHROPIC_API_KEY: 'k' });
    expect(env).toEqual({ PATH: '/bin', ANTHROPIC_API_KEY: 'k', CI: '1' });
  });

  it('더하는 값도 토큰 이름이면 넣지 않는다', () => {
    expect(projectEnv({ CLAUDE_CODE_OAUTH_TOKEN: 'x' }, {})).toEqual({});
  });
});
