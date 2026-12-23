import { describe, expect, it } from 'vitest';
import { quickInput } from './quick-command.js';

const files: Record<string, string> = { fix: '$ARGUMENTS 를 고쳐줘', 'ns:pr': '본문' };
const lookup = (name: string, args: string): string | null => (files[name] === undefined ? null : files[name]!.replace('$ARGUMENTS', args));

describe('델피 작은 대화창의 /명령', () => {
  it('/가 아닌 글은 그대로 보낸다', () => {
    expect(quickInput('  결제 고쳐줘 ', lookup)).toEqual({ kind: 'send', text: '결제 고쳐줘' });
  });

  it('Claude Code 명령 파일은 펼쳐서 보낸다', () => {
    expect(quickInput('/fix 결제 타임아웃', lookup)).toEqual({ kind: 'send', text: '결제 타임아웃 를 고쳐줘' });
    expect(quickInput('/ns:pr', lookup)).toEqual({ kind: 'send', text: '본문' });
  });

  it('없는 명령과 앱 명령은 모델에 보내지 않고 안내한다', () => {
    for (const t of ['/clear', '/nope 1', '/']) expect(quickInput(t, lookup).kind).toBe('notice');
  });

  it('//로 시작하면 한 칸 떼고 글 그대로 보낸다', () => {
    expect(quickInput('//clear 라고 썼어', lookup)).toEqual({ kind: 'send', text: '/clear 라고 썼어' });
  });
});
