import { describe, expect, it } from 'vitest';
import { slashParts } from './code-breaks.js';

describe('slashParts', () => {
  it('경로는 / 뒤에서만 나눈다(표 칸에서 폴더 단위로 줄을 바꾸게)', () => {
    expect(slashParts('packages/desktop/src/main/main.ts')).toEqual(['packages/', 'desktop/', 'src/', 'main/', 'main.ts']);
  });

  it('/ 가 없거나 끝에만 있으면 그대로 한 조각이다', () => {
    expect(slashParts('main.ts:42')).toEqual(['main.ts:42']);
    expect(slashParts('dist/')).toEqual(['dist/']);
  });

  it('조각을 이으면 원래 글과 같다(복사해도 그대로)', () => {
    const text = '@anthropic-ai/claude-agent-sdk';
    expect(slashParts(text).join('')).toBe(text);
  });
});
