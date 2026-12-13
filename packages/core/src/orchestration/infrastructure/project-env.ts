/** 사용자 프로젝트로 넘기지 않는 값: Claude 구독 로그인 토큰. (ANTHROPIC_API_KEY 는 사용자 앱이 쓸 수 있어 그대로 둔다) */
const HELD_BACK = new Set(['CLAUDE_CODE_OAUTH_TOKEN']);

/**
 * 사용자 프로젝트 명령(개발 서버·테스트·빌드 검사)을 띄울 환경. rauha 를 띄운 셸의 환경을 물려주되
 * Claude 구독 토큰은 빼서, 프로젝트 스크립트나 그 의존성이 읽거나 로그에 남기지 못하게 한다.
 */
export function projectEnv(extra: Record<string, string> = {}, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries({ ...base, ...extra })) if (!HELD_BACK.has(k.toUpperCase())) env[k] = v;
  return env;
}
