import type { AccountBlock } from '../application/ports.js';

/** "You've hit your session limit · resets 5:40pm (Asia/Seoul)" 같은 구독 한도 문장 */
const LIMIT = /You['’]ve hit your [\w ]*limit[^\n]*/i;

/**
 * 팀원 호출 오류가 구독 사용 한도 때문인지. 그렇다면 풀리는 시각이 든 문장을, 아니면 null.
 * 한도에 걸린 뒤에는 몇 번을 다시 불러도 같은 오류라서, 서비스가 바로 멈추는 데 쓴다.
 */
export function usageLimitMessage(error: string | null): string | null {
  if (error === null) return null;
  return LIMIT.exec(error)?.[0].trim() ?? null;
}

/** Claude Code가 로그인이 안 됐거나 인증이 풀렸을 때 내는 오류 */
const LOGIN =
  /Not logged in|Please run \/login|authentication_failed|Failed to authenticate|Invalid authentication credentials|Invalid API key|invalid x-api-key|authentication_error|OAuth (?:token|session) (?:has )?expired|could not be refreshed/i;

/** API 키가 거절됐다는 오류(구독 로그인이 아니라 환경변수의 키가 쓰였다는 뜻일 수 있다) */
const API_KEY = /Invalid API key|invalid x-api-key/i;

/** 팀원 호출 오류가 계정 문제(사용 한도, 로그인 안 됨)인지. 아니면 null. */
export function accountBlock(error: string | null): AccountBlock | null {
  const limit = usageLimitMessage(error);
  if (limit !== null) return { reason: 'usage-limit', message: limit };
  if (error !== null && API_KEY.test(error)) return { reason: 'login', message: 'API 키가 거절됐어요. 앱은 PC 의 ANTHROPIC_API_KEY 환경변수를 쓰지 않으니, 이 계정에 API 키로 로그인돼 있는 상태예요. 설정의 계정 칸에서 "Log in with another account"로 구독 계정에 다시 로그인해 주세요. API 키를 쓰려는 거라면 키가 유효한지, 크레딧이 남았는지 Anthropic 콘솔에서 확인해 주세요.' };
  if (error !== null && LOGIN.test(error)) return { reason: 'login', message: '이 프로필은 Claude에 로그인되어 있지 않거나 로그인이 만료됐어요. 앱에서는 설정의 계정 칸에서 "Claude 로그인"을 누르고, 터미널에서는 /exit로 나간 뒤 rauha login(프로필을 쓰면 rauha login --profile 이름)을 실행해 주세요.' };
  return null;
}
