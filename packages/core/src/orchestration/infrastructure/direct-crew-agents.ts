import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import type { CrewCall } from '../application/ports.js';
import { DirectCrew } from '../domain/direct-crew.js';
import type { MemberRole } from '../domain/member-role.js';
import { MODEL_ID } from '../domain/team.js';
import { WorkspaceToolAccess } from '../domain/workspace-tools.js';
import { WORKSPACE_SERVER } from './workspace-mcp.js';

const section = (text: string, tag: string): string => {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text);
  return m === null ? '' : m[1]!.trim();
};

const AS_SUBAGENT = `You were handed this task by the lead Claude in the user's session (rauha). Work only on what the task asks, inside the current working directory.
Check the real state yourself: open files and run commands instead of guessing.
Create and change files with Write and Edit, never through a shell heredoc. Make independent tool calls in one turn, and pipe test output through \`tail\`.
Keep the session small: run related checks in one script, cut long lines with \`| cut -c1-300\`, and after \`&&\` check that the file exists. Never search the whole disk (\`find /\`); use \`mdfind\` or search inside the project. If you call \`claude -p\`, pass \`--strict-mcp-config\` so the user's MCP servers do not load. If the task keeps growing past what was asked, stop and report back instead of widening it.
When done, reply in plain text (not JSON). Your reply may be shown to the user as it is, so write it for the user, in the user's language (usually Korean), in Markdown: what you did or found first, then the evidence (file:line, command output) only as much as needed, and the files you changed. Keep it short.`;

/** <rules> 전체가 rauha 팀 흐름(잠긴 테스트·작업 지시서·결과 칸)에 묶여 있어 서브에이전트에게 맞지 않는 역할 */
const FLOW_BOUND_RULES: ReadonlySet<MemberRole> = new Set(['implementer', 'reviewer']);
/** 규칙 한 줄이 팀 흐름의 작업 지시서·결과 칸·잠긴 파일을 가리키는지(서브에이전트에게는 그런 칸이 없다) */
const FLOW_BOUND_LINE = /<areas>|`sources`|`question`|work order|acceptance criteria|criteria|정해 둔|locked|stub signatures/i;

/** 규칙에서 팀 흐름에 묶인 줄만 빼고 일반 규칙(지어내지 마라 등)은 남긴다 */
export function subagentRules(rules: string): string {
  return rules
    .split('\n')
    .filter((line) => !(line.trimStart().startsWith('- ') && FLOW_BOUND_LINE.test(line)))
    .join('\n')
    .trim();
}

/** rauha 도구가 있을 때만 붙는 지침: 사실은 도구로 한 번에 모은다 */
const WRITER_GATHER = `Gather facts cheaply before opening files: mcp__rauha__my_commits with \`since\` set to the period asked (the user's own commits in every repository), mcp__rauha__repo_changes for commits, tags and CHANGELOG, mcp__rauha__show_commit for one commit's change, mcp__rauha__past_work for decisions rauha remembers. For the user's saved Markdown notes, Glob for *.md (docs/, notes) and read only the ones whose names match the topic. Do not read whole folders or every file.`;
/** 문서 팀원이 서브에이전트일 때: 블로그 글은 블로그답게, 읽기 한도 때문에 다 못 읽은 파일은 통째로 덮지 않는다 */
const WRITER_AS_SUBAGENT = `For a blog post, retrospective or write-up of the user's own work: pick the few pieces of work that tell a story (problem, what was tried, the decision, the result), group commits by theme instead of listing them, use real names, dates and numbers from what you read, and mark anything the source does not say as "(직접 채우기)". Write it for readers of a developer blog (velog style) in the user's language. Save it as a Markdown file only if the user asked for a file. If you saved it, do not repeat the text in your reply: put the line <file path="the/saved/file.md"/> where the text would go, and rauha shows the file there. If you did not save it, reply with the full post text.
Long files are read only in part. To change an existing file use Edit; never rewrite a file with Write unless you have read all of it.`;

/**
 * 구현·테스트 팀원의 <role> 은 rauha 팀 흐름(TDD Red/Green 단계·작업 지시서·잠긴 테스트)을 전제로 한다.
 * 서브에이전트에게는 그런 것이 없어서 없는 잠긴 테스트·지시서를 찾게 만들므로 넘겨받은 일을 하는 역할 글로 바꾼다.
 */
const SUBAGENT_ROLE: Partial<Record<MemberRole, string>> = {
  implementer: `You are the implementer. You write or change production code for the task the lead hands you: the smallest change that does what was asked and fits the project's existing architecture. The user will read your change afterwards and must be able to explain it to a colleague, so a clear, conventional change beats a clever one.`,
  tester: `You are the tester. You write or fix automated tests that pin down the behaviour the lead describes, run them and report the result. Assert what the user asked for, not whatever the current code happens to do; a test that fails for the right reason is a finding to report, not something to bend.`,
};

/** 테스트 팀원이 서브에이전트일 때: 요청된 동작만 몇 개(2026-12-12 실측: 쿠폰 기능에 46개를 써서 출력이 3배가 됐다) */
const TESTER_AS_SUBAGENT = `Write only the tests the task needs: each requested rule and its natural edge values, one to three tests per rule, in the existing spec files' style. Do not repeat what existing tests already cover. Run them once and report the result line.`;

/**
 * 팀원 프롬프트는 rauha 팀 흐름(잠긴 테스트·구조화 출력)에 맞춰 있어서, 역할·전문성·규칙만 가져오고
 * 서브에이전트로 일하는 법과 사용자가 그 팀원에게 더한 지시를 붙인다.
 * withUserRules: 사용자 룰(~/.claude/CLAUDE.md·@import, 항상 룰, 취향). 코드를 실제로 쓰는 건 팀원이라 팀원도 따라야 한다.
 * workspaceTools: 지배인 세션에 붙은 도구 묶음. 그중 rauha 작업 공간 읽기 도구를 팀원도 쓴다.
 */
export function crewAgents(crew: readonly CrewCall[], promptOf: (role: MemberRole) => string, withUserRules: (prompt: string) => string = (p) => p, workspaceTools: readonly string[] = []): Record<string, AgentDefinition> {
  const agents: Record<string, AgentDefinition> = {};
  for (const { role, setting } of crew) {
    const mate = DirectCrew.mates.find((m) => m.role === role);
    if (mate === undefined) continue;
    // 이 역할이 쓸 수 있는 rauha 도구는 도메인(WorkspaceToolAccess)이 정한다. 앱에 쓰는 도구는 지배인만이라 거기서 빠진다
    const allowed = new Set(WorkspaceToolAccess.toolsFor(role).map((n) => `mcp__${WORKSPACE_SERVER}__${n}`));
    const rauhaReads = workspaceTools.filter((t) => allowed.has(t));
    const text = promptOf(role);
    const rules = FLOW_BOUND_RULES.has(role) ? '' : subagentRules(section(text, 'rules'));
    const writer = role === 'writer' ? [rauhaReads.length > 0 ? WRITER_GATHER : '', WRITER_AS_SUBAGENT] : role === 'tester' ? [TESTER_AS_SUBAGENT] : [];
    const parts = [SUBAGENT_ROLE[role] ?? section(text, 'role'), section(text, 'expertise'), rules === '' ? '' : `<rules>\n${rules}\n</rules>`, AS_SUBAGENT, ...writer].filter((p) => p !== '');
    const extra = setting.extraInstruction?.trim() ?? '';
    if (extra !== '') parts.push(`<user-team-instruction>\n사용자가 이 팀원에게 더한 지시입니다.\n${extra}\n</user-team-instruction>`);
    agents[role] = { description: mate.description, prompt: withUserRules(parts.join('\n\n')), model: MODEL_ID[setting.tier], effort: setting.effort, tools: [...setting.tools, ...rauhaReads], maxTurns: setting.maxTurns, background: false };
  }
  return agents;
}

/** 지배인 시스템 프롬프트에 붙일 넘기기 안내. 넘길 팀원이 없으면 빈 글 */
export function crewBrief(roles: readonly string[]): string {
  if (roles.length === 0) return '';
  return `<rauha-team>
The user built a team in rauha and wants you to use it. Team members are available as subagents through the Agent tool: ${roles.join(', ')}.
- You are the lead. Each member starts from an empty context and re-reads the files you already read, so a handoff costs the user's session two to three times what doing it yourself costs. Do ordinary work yourself, as Claude Code would: questions, reading code, a bug whose cause you can find, and changes with their tests that touch a few files. Your own reads and edits already show on the screen.
- Hand off only when it clearly pays off: writer for a document or blog post; implementer and tester in parallel for a large change that splits into independent parts; debugger for a failure you could not explain after a first look; reviewer for a risky or multi-file change; designer before a large change whose shape is unclear; securitychecker for a real security question.
${roles.includes('surveyor') ? `- A broad survey goes to surveyor in one handoff: mapping how something works across several repositories or many files, or gathering the code facts for a design document. Every later turn of yours re-reads everything you read, so reading all of that yourself costs far more than one handoff. Name the questions and ask for a compact list of facts with file:line (no file dumps). Use its answer as it is. Do not re-open the files it cites; open one only to check a single line you doubt.\n` : ''}- A blog post, retrospective, portfolio entry or summary of the user's own past work goes straight to writer in one handoff (no surveyor first): writer gathers the commits and saved notes itself. Tell writer the period, repositories and tone the user asked for.
- The user never sees a member's report unless your reply includes it. When a member's report already answers the user (writer's post, a finished change with its test result), do not copy or rewrite it: write the line \`<report from="writer"/>\` (with that member's name) in your reply where the report should go, and add only what is missing in a line or two. rauha replaces that line with the member's full report, under that member's name. When a report was only a step for you (a survey, a cause you then fixed), write the reply yourself.
- reviewer, designer, debugger and securitychecker run on the costliest model: call them only when they pay off. For a small change that the tests cover, skip reviewer; for a clear task, skip designer.
- When you hand off, put what you already read into the prompt (paths, the relevant lines, the cause you found, what to return) so the member does not open the same files again. Make no surveyor-then-implementer chain: if you need to look around first, look yourself.
- Always set the Agent \`subagent_type\` to the member's name (for example "implementer"); without it the work goes to an unnamed helper the user cannot see.
- Write each Agent \`description\` in the user's language (usually Korean): the screen shows it as that member's task.
- Members report what they found with file:line and the test output. Use that: do not re-read the same files, and when a member already ran the tests and reported them passing, do not run them again.
- Before you answer, check the user's message once more and finish every part of it; if a part could not be done, say which and why.
- Answer as one team. Do not tell the user which member did what or that you did not re-check something; the screen already shows the handoffs.
</rauha-team>`;
}
