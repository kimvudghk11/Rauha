import { describe, expect, it } from 'vitest';
import { CrewAnswer } from './crew-answer.js';

const writer = { role: 'writer' as const, text: '# 이번 주 회고\n본문' };
const implementer = { role: 'implementer' as const, text: 'discount 를 추가했고 테스트 16개 통과' };
const tester = { role: 'tester' as const, text: '테스트 7개 추가, 모두 통과' };

describe('팀원 보고를 답으로 쓰기', () => {
  it('팀장이 보고 자리 표시만 쓰면 그 팀원 보고가 그대로 답이 되고, 답한 사람은 그 팀원이다(팀장이 같은 글을 다시 쓰지 않게)', () => {
    const a = CrewAnswer.compose('<report from="writer"/>', [writer]);
    expect(a).toEqual({ answer: writer.text, by: 'writer' });
  });

  it('팀장이 덧붙인 말은 보고 앞뒤 그 자리에 남긴다', () => {
    const a = CrewAnswer.compose('<report from="writer"/>\n\n제목은 직접 고르세요.', [writer]);
    expect(a?.answer).toBe(`${writer.text}\n\n제목은 직접 고르세요.`);
    expect(a?.by).toBe('writer');
  });

  it('여러 팀원 보고를 함께 쓰면 팀원마다 이름을 달고, 답한 사람은 팀장이다', () => {
    const a = CrewAnswer.compose('<report from="implementer"/>\n<report from="tester"/>\n둘 다 끝났어요.', [implementer, tester]);
    expect(a?.answer).toContain('**구현 팀원**\n' + implementer.text);
    expect(a?.answer).toContain('**테스트 팀원**\n' + tester.text);
    expect(a?.answer.endsWith('둘 다 끝났어요.')).toBe(true);
    expect(a?.by).toBeNull();
  });

  it('같은 팀원이 여러 번 보고했으면 마지막 보고를 쓴다', () => {
    const a = CrewAnswer.compose("<report from='writer' />", [{ role: 'writer', text: '초안' }, writer]);
    expect(a?.answer).toBe(writer.text);
  });

  it('보고 표시가 없으면 팀장 글이 그대로 답이다(조사·원인 분석 보고는 중간 결과라 팀장이 직접 답한다)', () => {
    expect(CrewAnswer.compose('직접 고쳤어요.', [implementer])).toEqual({ answer: '직접 고쳤어요.', by: null });
  });

  it('보고하지 않은 팀원 이름을 썼어도 보고가 있으면 가장 최근 보고로 채운다(답이 비어 한 번 더 부르면 세션만 쓰고 팀장이 헷갈렸다)', () => {
    expect(CrewAnswer.compose('<report from="writr"/>', [implementer, writer])).toEqual({ answer: writer.text, by: 'writer' });
  });

  it('보고하지 않은 팀원을 가리키면 그 표시만 지우고, 남은 글이 없으면 답이 없다', () => {
    expect(CrewAnswer.compose('<report from="writer"/>\n끝', [])).toEqual({ answer: '끝', by: null });
    expect(CrewAnswer.compose('<report from="writer"/>', [])).toBeNull();
    expect(CrewAnswer.compose('   ', [writer])).toBeNull();
  });
});
