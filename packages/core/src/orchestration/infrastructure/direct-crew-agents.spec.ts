import { describe, expect, it } from 'vitest';
import { crewAgents, crewBrief } from './direct-crew-agents.js';

const setting = { tier: 'opus' as const, effort: 'high' as const, maxTurns: 40, maxBudgetUsd: 5, tools: ['Read', 'Grep', 'Edit'], readsProject: true };
const prompt = '<role>\nYou are the tester.\n</role>\n\n<expertise>\nSenior QA.\n</expertise>\n\n<steps>\n1. Read <files>.\n</steps>\n\n<output>json</output>';

describe('팀원을 메인 채팅 Claude 의 서브에이전트로', () => {
  it('CLAUDE.md 는 코드를 쓰거나 검사하는 팀원에게만 붙인다(조사·문서·설계 팀원은 빼서 부를 때마다 11KB 를 아낀다). 비밀값 금지는 모두에게', () => {
    const all = ['surveyor', 'writer', 'designer', 'implementer', 'tester', 'debugger', 'reviewer', 'securitychecker'].map((role) => ({ role: role as never, setting }));
    const agents = crewAgents(all, () => prompt, (p, md) => (md ? `${p}\n<claude-md/>` : p));
    const withMd = Object.entries(agents).filter(([, a]) => a.prompt.includes('<claude-md/>')).map(([r]) => r);
    expect(withMd.sort()).toEqual(['debugger', 'implementer', 'reviewer', 'securitychecker', 'tester']);
    for (const a of Object.values(agents)) expect(a.prompt).toContain('Never read or print secret values');
  });

  it('역할마다 반복되던 "Use this depth…" 줄은 빼고 공통 지침에 한 번만 둔다', () => {
    const withDepth = prompt.replace('Senior QA.', 'Senior QA.\nUse this depth to see further, never to guess: every claim still rests on what you read.');
    const p = crewAgents([{ role: 'reviewer', setting }], () => withDepth)['reviewer']!.prompt;
    expect(p).toContain('Senior QA.');
    expect(p).not.toContain('Use this depth');
    expect(p).toContain("the project's own conventions win over your preferences");
  });

  it('surveyor 는 팀 흐름의 "영역 노트" 대신 지배인이 넘긴 질문에 사실 목록으로 답하는 역할 글을 받는다', () => {
    const p = crewAgents([{ role: 'surveyor', setting }], () => '<role>\nYou write short notes about parts ("areas") of one repository.\n</role>')['surveyor']!.prompt;
    expect(p).toContain('You are the surveyor');
    expect(p).not.toContain('areas');
  });

  it('팀 설정의 모델·도구·턴 한도로 서브에이전트를 만든다', () => {
    const agents = crewAgents([{ role: 'tester', setting }], () => prompt);
    expect(Object.keys(agents)).toEqual(['tester']);
    expect(agents['tester']!.model).toBe('claude-opus-5-5');
    expect(agents['tester']!.tools).toEqual(['Read', 'Grep', 'Edit']);
    expect(agents['tester']!.maxTurns).toBe(40);
    expect(agents['tester']!.effort).toBe('high');
    expect(agents['tester']!.background).toBe(false);
    expect(agents['tester']!.description.length).toBeGreaterThan(10);
  });

  it('역할 프롬프트에서 역할·전문성만 가져오고 TDD 단계·출력 형식은 뺀다', () => {
    const p = crewAgents([{ role: 'debugger', setting }], () => prompt.replace('the tester', 'the debugger'))['debugger']!.prompt;
    expect(p).toContain('You are the debugger.');
    expect(p).toContain('Senior QA.');
    expect(p).not.toContain('<steps>');
    expect(p).not.toContain('<output>');
    expect(p).toContain('plain text');
  });

  it('구현·테스트 팀원은 팀 흐름(TDD 단계·작업 지시서·잠긴 테스트) 대신 넘겨받은 일을 하는 역할 글을 받는다(없는 잠긴 테스트를 찾지 않게)', async () => {
    const { PromptLibrary } = await import('./prompt-library.js');
    const lib = await PromptLibrary.load(PromptLibrary.defaultDir());
    const agents = crewAgents([{ role: 'implementer', setting }, { role: 'tester', setting }], (r) => lib.system(r));
    for (const role of ['implementer', 'tester']) {
      const p = agents[role]!.prompt;
      expect(p).toMatch(new RegExp(`You are the ${role}`));
      expect(p).toContain('the lead');
      expect(p).not.toMatch(/work order|locked|TDD loop|Red step|Green step/i);
      expect(p).toContain('senior');
    }
  });

  it('사용자가 팀원에게 더한 지시를 그대로 붙인다', () => {
    const p = crewAgents([{ role: 'tester', setting: { ...setting, extraInstruction: '테스트 이름은 한국어로' } }], () => prompt)['tester']!.prompt;
    expect(p).toContain('테스트 이름은 한국어로');
  });

  it('사용자 룰(회사 CLAUDE.md·항상 룰)을 팀원 프롬프트에도 붙인다(코드는 팀원이 쓴다)', () => {
    const p = crewAgents([{ role: 'tester', setting }], () => prompt, (x) => `${x}\n<claude-md>회사 룰</claude-md>`)['tester']!.prompt;
    expect(p.endsWith('<claude-md>회사 룰</claude-md>')).toBe(true);
  });

  it('rauha 작업 공간 읽기 도구를 팀원도 받는다(앱에 쓰는 도구는 지배인만)', () => {
    const ws = ['mcp__rauha__my_commits', 'mcp__rauha__past_work', 'mcp__rauha__remember', 'mcp__rauha__add_todo', 'mcp__rauha__keep_rule'];
    const tools = crewAgents([{ role: 'writer', setting }], () => prompt, (p) => p, ws)['writer']!.tools;
    expect(tools).toEqual(['Read', 'Grep', 'Edit', 'mcp__rauha__my_commits', 'mcp__rauha__past_work']);
  });

  it('지어내지 말라는 규칙(<rules>)은 팀원 프롬프트에 남긴다(구현·리뷰처럼 팀 흐름에 묶인 규칙은 뺀다)', () => {
    const withRules = `${prompt}\n<rules>\n- Do not invent numbers.\n</rules>`;
    expect(crewAgents([{ role: 'writer', setting }], () => withRules)['writer']!.prompt).toContain('Do not invent numbers.');
    expect(crewAgents([{ role: 'implementer', setting }], () => withRules)['implementer']!.prompt).not.toContain('Do not invent numbers.');
  });

  it('규칙 중 작업 지시서·결과 칸에 묶인 줄만 빼고 일반 규칙은 남긴다(실측 리뷰: 조사 팀원의 `sources`·`<areas>` 줄이 그대로 갔다)', () => {
    const rules = `<rules>
- Write only what the files you opened show.
- \`sources\` lists only the files you actually opened for that note, as exact paths from \`<areas>\`.
- Lock in what the acceptance criteria require and their natural edge values, nothing more.
- One behaviour per test; name tests after the rule they check.
</rules>`;
    const surveyor = crewAgents([{ role: 'surveyor', setting }], () => `${prompt}\n${rules}`)['surveyor']!.prompt;
    expect(surveyor).toContain('Write only what the files you opened show.');
    expect(surveyor).not.toContain('`sources`');
    const tester = crewAgents([{ role: 'tester', setting }], () => `${prompt}\n${rules}`)['tester']!.prompt;
    expect(tester).toContain('One behaviour per test');
    expect(tester).not.toContain('acceptance criteria');
  });

  it('문서 팀원: rauha 도구가 있으면 그걸로 모으라고 하고, 없으면 도구 이름 없이 일반 지침만 준다(없는 도구를 부르다 실패하지 않게)', () => {
    const ws = ['mcp__rauha__my_commits', 'mcp__rauha__repo_changes'];
    const withTools = crewAgents([{ role: 'writer', setting }], () => prompt, (p) => p, ws)['writer']!.prompt;
    expect(withTools).toContain('mcp__rauha__my_commits');
    expect(withTools).toMatch(/velog/);
    const without = crewAgents([{ role: 'writer', setting }], () => prompt)['writer']!.prompt;
    expect(without).not.toContain('mcp__rauha__');
    expect(without).toMatch(/velog/);
  });

  it('문서 팀원은 읽기 한도 때문에 다 읽지 못한 파일을 Write 로 통째로 다시 쓰지 않는다고 안내한다', () => {
    expect(crewAgents([{ role: 'writer', setting }], () => prompt)['writer']!.prompt).toMatch(/never rewrite .*Write/i);
  });

  it('rauha 도구 이름은 도메인(WorkspaceToolAccess)이 정한 역할별 목록만 따른다(쓰기 도구를 따로 베끼지 않는다)', () => {
    const ws = ['mcp__rauha__my_commits', 'mcp__rauha__add_todo', 'mcp__rauha__unknown_tool'];
    expect(crewAgents([{ role: 'writer', setting }], () => prompt, (p) => p, ws)['writer']!.tools).toEqual(['Read', 'Grep', 'Edit', 'mcp__rauha__my_commits']);
  });

  it('블로그·회고처럼 내 작업을 정리하는 글은 조사 없이 문서 팀원에게 바로 넘기라고 안내하고, 안내는 rauha 도구 유무에 기대지 않는다', () => {
    const brief = crewBrief(['surveyor', 'writer']);
    expect(brief).toMatch(/blog/i);
    expect(brief).toContain('straight to writer');
    expect(brief).not.toContain('rauha tools');
  });

  it('비싼 팀원(reviewer·designer·debugger·securitychecker)은 필요할 때만 부르라고 안내한다', () => {
    const brief = crewBrief(['reviewer', 'implementer']);
    expect(brief).toMatch(/costliest/i);
    expect(brief).toContain('skip reviewer');
  });

  it('보통 일(몇 파일 읽고 고치고 테스트)은 지배인이 직접 한다: 넘기면 팀원이 같은 파일을 새 컨텍스트로 다시 읽어 세션이 2~3배 든다(2026-12-12 실측: 쿠폰 기능 0.117 → 0.384)', () => {
    const brief = crewBrief(['surveyor', 'implementer', 'tester']);
    expect(brief).toContain('Do ordinary work yourself');
    expect(brief).not.toContain('so delegate: any request that needs looking through the code');
    expect(brief).not.toContain('Do not edit files yourself');
  });

  it('여러 레포·많은 파일을 훑는 넓은 조사는 조사 팀원에게 한 번에 넘겨 사실 목록만 받는다: 지배인이 직접 읽으면 읽은 것이 매 턴 다시 읽힌다(2026-12-15 실측: 설계 문서 1건 24턴, 맥락 5.2만 → 17.9만)', () => {
    const brief = crewBrief(['surveyor', 'implementer']);
    expect(brief).toContain('broad survey');
    expect(brief).toContain('compact list of facts');
    expect(brief).toContain('Do not re-open the files it cites');
    expect(crewBrief(['implementer'])).not.toContain('broad survey');
  });

  it('넘길 때는 이미 읽은 내용을 프롬프트에 담고, 조사 팀원을 먼저 거치는 사슬을 만들지 않는다', () => {
    const brief = crewBrief(['surveyor', 'implementer']);
    expect(brief).toContain('what you already read');
    expect(brief).toContain('no surveyor-then-implementer chain');
  });

  it('팀원 보고가 그대로 답이면 지배인은 같은 글을 다시 쓰지 않고 보고 자리 표시만 쓴다', () => {
    const brief = crewBrief(['writer', 'implementer']);
    expect(brief).toContain('<report from="writer"/>');
    // 실측(2026-12-12): 표시 없이 "글은 위 내용 그대로"라고만 답해 블로그 글이 화면에 안 보였다
    expect(brief).toMatch(/never sees a member's report unless your reply includes it/i);
    expect(brief).toMatch(/do not (copy|rewrite)/i);
    expect(brief).not.toMatch(/show the user writer's full text/i);
  });

  it('팀원 보고는 사용자에게 그대로 보일 수 있어 사용자 언어로 쓰게 하고, 문서 팀원은 저장한 파일 내용을 보고에 다시 쓰지 않고 파일 표시만 쓴다', () => {
    const agents = crewAgents([{ role: 'writer', setting }, { role: 'implementer', setting }], () => prompt);
    expect(agents['implementer']!.prompt).toMatch(/shown to the user as it is/i);
    expect(agents['implementer']!.prompt).toMatch(/user's language/i);
    expect(agents['writer']!.prompt).toContain('<file path=');
    expect(agents['writer']!.prompt).not.toMatch(/reply with the full post text either way/i);
  });

  it('팀원이 테스트 실행 결과를 보고했으면 지배인이 같은 테스트를 다시 돌리지 않는다', () => {
    expect(crewBrief(['implementer'])).toContain('do not run them again');
  });

  it('팀원도 파일은 Write·Edit 로 쓰고, 셸 heredoc 으로 여러 파일을 한 번에 쓰지 않는다', () => {
    const agents = crewAgents([{ role: 'implementer', setting }], () => prompt);
    expect(agents['implementer']!.prompt).toContain('Create and change files with Write and Edit');
  });

  it('팀원도 세션을 아낀다: 시험은 한 스크립트로·긴 줄 자르기·디스크 전체 검색 금지·claude -p 는 사용자 설정 없이·&& 뒤 파일 확인·일이 커지면 멈추고 보고(2026-12-15 실측: 도구 호출 약 30번·claude -p 약 12번)', () => {
    const p = crewAgents([{ role: 'tester', setting }], () => prompt)['tester']!.prompt;
    expect(p).toContain('one script');
    expect(p).toContain('cut -c');
    expect(p).toContain('mdfind');
    expect(p).toContain('--strict-mcp-config');
    expect(p).toMatch(/check that the file exists/);
    expect(p).toMatch(/stop and report back/);
  });

  it('테스트 팀원은 요청된 동작과 그 경계값만 몇 개 쓴다(실측: 쿠폰 기능에 테스트 46개, 혼자 한 Claude 는 6개)', () => {
    const agents = crewAgents([{ role: 'tester', setting }], () => prompt);
    expect(agents['tester']!.prompt).toContain('only the tests the task needs');
  });

  it('팀원 목록에 없는 역할은 빼고, 넘길 팀원이 없으면 안내도 없다', () => {
    expect(crewAgents([{ role: 'router', setting }], () => prompt)).toEqual({});
    expect(crewBrief([])).toBe('');
    expect(crewBrief(['tester', 'implementer'])).toContain('tester, implementer');
  });

});
