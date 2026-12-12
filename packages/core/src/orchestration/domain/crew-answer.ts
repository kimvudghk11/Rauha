import { CREW_WORK } from './direct-crew.js';
import type { MemberRole } from './member-role.js';

/** 팀원(서브에이전트)이 지배인에게 돌려준 보고 한 편 */
export interface CrewReport {
  readonly role: MemberRole;
  readonly text: string;
}

/** 지배인 글 안의 보고 자리 표시: <report from="writer"/> */
const MARK = /<report\s+from\s*=\s*["']([a-z]+)["']\s*\/?>(?:\s*<\/report>)?/gi;

/**
 * 메인 채팅 Claude(지배인)의 마지막 글 + 팀원 보고 → 사용자에게 보일 답.
 * 팀원 보고가 이미 답이면 지배인은 같은 글을 다시 쓰지 않고 자리 표시만 쓴다(같은 글을 두 번 생성하지 않게).
 * 답한 사람(by)은 보고 하나만 그대로 쓴 답이면 그 팀원, 아니면 지배인(null).
 */
export class CrewAnswer {
  private constructor(
    readonly answer: string,
    readonly by: MemberRole | null,
  ) {}

  static compose(leadText: string, reports: readonly CrewReport[]): { readonly answer: string; readonly by: MemberRole | null } | null {
    const latest = new Map<string, CrewReport>();
    for (const r of reports) latest.set(r.role, r);
    // 이름을 잘못 썼으면 가장 최근 보고를 가리킨 것으로 본다
    const last = reports.at(-1);
    const pick = (role: string): CrewReport | undefined => latest.get(role.toLowerCase()) ?? last;
    const used = [...new Set([...leadText.matchAll(MARK)].map((m) => pick(m[1]!)?.role).filter((role): role is MemberRole => role !== undefined))];
    const named = used.length > 1;
    const answer = leadText
      .replace(MARK, (_, role: string) => {
        const report = pick(role);
        if (report === undefined) return '';
        return named ? `**${CREW_WORK[report.role] ?? '팀원'} 팀원**\n${report.text.trim()}` : report.text.trim();
      })
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (answer === '') return null;
    const by = used.length === 1 && leadText.replace(MARK, '').trim().length <= SHORT_NOTE ? used[0]! : null;
    return new CrewAnswer(answer, by);
  }
}

/** 지배인이 보고에 덧붙인 말이 이보다 길면 지배인이 답한 것으로 본다 */
const SHORT_NOTE = 200;
