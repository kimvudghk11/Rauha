import { DirectCrew } from '../../domain/direct-crew.js';
import type { MemberRole } from '../../domain/member-role.js';

/** 메인 채팅 Claude(원문 그대로)의 결과. 모양이 틀렸거나 빈 글이면 null(그때는 멈춘 이유·부분 결과를 보인다) */
export class DirectAnswerDto {
  private constructor() {}

  static read(output: unknown): string | null {
    if (typeof output !== 'object' || output === null) return null;
    const answer = (output as Record<string, unknown>)['answer'];
    return typeof answer === 'string' && answer.trim() !== '' ? answer.trim() : null;
  }

  /** 팀원 보고를 그대로 답으로 썼으면 그 팀원(지배인이 넘길 수 있는 팀원만). 지배인이 답했으면 null */
  static answeredBy(output: unknown): MemberRole | null {
    if (typeof output !== 'object' || output === null) return null;
    const by = (output as Record<string, unknown>)['by'];
    return typeof by === 'string' ? DirectCrew.roleOf(by) : null;
  }
}
