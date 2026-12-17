import { DomainError } from '../../../shared/domain-error.js';
import { MEMBER_ROLES, ROLE_INFO, type MemberRole } from '../../domain/member-role.js';
import type { ModelTier } from '../../domain/team.js';

export type { MemberRole };

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface RoleSetting {
  readonly tier: ModelTier;
  readonly effort: Effort;
  readonly maxTurns: number;
  readonly maxBudgetUsd: number;
  readonly tools: readonly string[];
  /** 프로젝트 설정(CLAUDE.md 등)을 읽는지. 입력 종류만 가르는 라우터는 읽지 않아 빨리 끝난다. */
  readonly readsProject: boolean;
  /** 사용자가 이 팀원에게 더한 지시(팀 설정). 시스템 프롬프트 끝에 붙는다. */
  readonly extraInstruction?: string;
  /** false 면 켜 둔 플러그인·스킬을 붙이지 않는다(가벼운 답: 세션 시작 훅·스킬 목록이 호출마다 입력을 늘린다). 없으면 역할 기준대로. */
  readonly plugins?: false;
}

/** 팀 설정에서 쓸 수 있는 도구 */
export const ROLE_TOOLS: readonly string[] = ['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch', 'Edit', 'Write', 'Bash'];

/** 끌 수 없는 팀원: 접수·라우터·답변·테스트·구현·리뷰·저장소 파악·부서장은 작업 흐름이 늘 부른다. */
export const REQUIRED_ROLES: readonly MemberRole[] = ['direct', 'intake', 'router', 'answerer', 'tester', 'implementer', 'reviewer', 'surveyor', 'chief'];

/** 사용자가 팀원 하나에 바꾼 것(안 바꾼 칸은 없다 = 기본값 그대로) */
export interface RoleOverride {
  readonly enabled?: boolean;
  readonly tier?: ModelTier;
  readonly effort?: Effort;
  readonly tools?: readonly string[];
  readonly extraInstruction?: string;
}

export type RoleOverrides = Readonly<Partial<Record<MemberRole, RoleOverride>>>;

const EXTRA_LIMIT = 2000;

const READ_TOOLS = ['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch'];
const WRITE_TOOLS = [...READ_TOOLS, 'Edit', 'Write', 'Bash'];
const TIERS: readonly ModelTier[] = ['sonnet', 'opus', 'fable'];
const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/** 상태 머신이 opus로 올렸을 때 쓰는 설정. 표에 없는 조합은 역할 기본값에서 모델만 바꾼다. */
const ESCALATED: Readonly<Partial<Record<MemberRole, Partial<Record<ModelTier, Partial<RoleSetting>>>>>> = {
  tester: { opus: { maxBudgetUsd: 2 } },
  implementer: { opus: { maxBudgetUsd: 4 }, fable: { maxBudgetUsd: 5 } },
};

/**
 * 역할별 모델·effort·상한. 모델은 보통 상태 머신이 배정하고(forAssignment), 실험대에서 바꿔 보기 쉽도록
 * `RAUHA_ROLE_<ROLE>=<tier>[:<effort>]` 환경 변수로 그 역할의 모델을 고정할 수 있다.
 */
export class RoleSettingsDto {
  private constructor(
    private readonly settings: Readonly<Record<MemberRole, RoleSetting>>,
    /** 환경 변수로 모델을 고정한 역할. 배정 모델을 무시한다. */
    private readonly pinned: ReadonlySet<MemberRole> = new Set(),
    /** 팀 설정에서 끈 역할. 부르면 DomainError. */
    private readonly disabled: ReadonlySet<MemberRole> = new Set(),
  ) {}

  static defaults(): RoleSettingsDto {
    return new RoleSettingsDto({
      intake: { tier: 'sonnet', effort: 'medium', maxTurns: 40, maxBudgetUsd: 1.5, tools: READ_TOOLS, readsProject: true },
      // 메인 채팅 기본: 사용자 말을 그대로 받아 Claude Code 처럼 읽고·확인하고·명령을 돌리고·시키면 고친다(쓰기는 가드·허락을 거친다).
      direct: { tier: 'sonnet', effort: 'medium', maxTurns: 100, maxBudgetUsd: 10, tools: WRITE_TOOLS, readsProject: true },
      tester: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 1, tools: WRITE_TOOLS, readsProject: true },
      implementer: { tier: 'sonnet', effort: 'medium', maxTurns: 120, maxBudgetUsd: 2, tools: WRITE_TOOLS, readsProject: true },
      // 리뷰어는 읽기만 한다. 같은 모델은 같은 실수를 놓치기 쉬워서 구현보다 한 단계 위(opus).
      reviewer: { tier: 'opus', effort: 'medium', maxTurns: 70, maxBudgetUsd: 2.5, tools: READ_TOOLS, readsProject: true },
      // 라우터는 입력 종류만 가른다. 도구도 프로젝트 설정도 없이 짧게.
      router: { tier: 'sonnet', effort: 'low', maxTurns: 4, maxBudgetUsd: 0.05, tools: [], readsProject: false },
      // 질문에는 코드나 공식 문서를 읽고 답하되 파일은 쓰지 않는다. 일반 기술 질문은 문서 여러 장을 열어 봐야 해서 턴·예산을 넉넉히.
      // "테스트 돌려봐", "git log 보여줘"처럼 명령 결과를 묻는 말은 사용자에게 시키지 않고 직접 돌려 답한다(위험한 명령은 ToolRisk가 묻는다).
      answerer: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 저장소 지식의 영역 메모를 쓴다. 이 저장소 파일만 보면 되니 웹 없이. 다른 팀원이 모두 이 메모에 기대므로
      // 예전 haiku 의 얕은 메모(구조를 덜 읽고 추측)가 뒤 작업 전체를 흐렸다 → sonnet(low). 한 번 쓰고 오래 쓰여 호출 수는 적다.
      surveyor: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 1.5, tools: ['Read', 'Grep', 'Glob'], readsProject: true },
      // 코드가 아닌 결과물(포트폴리오·보고서·정리 문서)을 만든다. git 기록을 읽어야 해서 Bash, 문서만 쓰므로 Write·Edit은 .md로 막는다.
      writer: { tier: 'sonnet', effort: 'medium', maxTurns: 100, maxBudgetUsd: 6, tools: ['Read', 'Grep', 'Glob', 'Bash', 'Write', 'Edit'], readsProject: true },
      // 설계 대화: 사용자와 여러 번 주고받으며 설계안을 쓴다. 코드와 문서는 읽기만 한다.
      designer: { tier: 'opus', effort: 'medium', maxTurns: 70, maxBudgetUsd: 4, tools: READ_TOOLS, readsProject: true },
      // 운영 요청(aws 같은 CLI로 조회·변경하고 결과를 알린다). 파일은 쓰지 않고 명령만 실행한다. 위험한 명령은 도구 검사가 사용자에게 묻는다.
      operator: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 3, tools: ['Read', 'Grep', 'Glob', 'Bash', 'WebSearch', 'WebFetch'], readsProject: true },
      // 증상을 받아 원인을 찾는다. 재현하려고 테스트를 돌릴 수 있지만 파일은 고치지 않고 보고만 한다(고치는 일은 사용자가 따로 시키면 작업 흐름으로 간다).
      debugger: { tier: 'opus', effort: 'medium', maxTurns: 120, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 바꾸기 전에 영향받을 곳과 깨질 수 있는 곳을 짚는다. git 기록·diff를 읽을 수 있지만 파일은 고치지 않는다.
      riskchecker: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 사업·제품 아이디어와 앱·웹 구성, 알맞은 아키텍처·패턴을 제안한다. 비슷한 서비스를 찾아볼 수 있어야 해서 웹 도구를 쓰고, 파일은 쓰지 않는다. 참신함이 중요해 노력 수준을 높인다.
      // 여러 저장소 요청을 저장소별 일과 그 사이의 약속으로 나누고, 끝난 뒤 약속이 양쪽 코드에서 맞는지 본다. 모든 저장소를 읽어야 해서 턴을 넉넉히.
      splitter: { tier: 'opus', effort: 'medium', maxTurns: 100, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      planner: { tier: 'opus', effort: 'medium', maxTurns: 80, maxBudgetUsd: 4, tools: READ_TOOLS, readsProject: true },
      // 부서장: 10년차 이상 리드급 판단으로 부서 일을 나누고(계획) 팀원의 보고를 하나로 모은다(종합). 판단이 커서 opus(2026-11-21 fable 에서 내림: 세션을 너무 씀). 파일은 쓰지 않는다.
      chief: { tier: 'opus', effort: 'medium', maxTurns: 60, maxBudgetUsd: 4, tools: READ_TOOLS, readsProject: true },
      bm: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      marketer: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      growth: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      uxdesigner: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      brand: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      // 의존성 점검 같은 읽기 명령을 돌릴 수 있다. 파일은 고치지 않는다.
      securitychecker: { tier: 'opus', effort: 'medium', maxTurns: 80, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 릴리스 노트를 쓰려고 git 기록을 읽는다.
      releaser: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 2, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 커밋·push·PR만 한다. git log로 메시지 관례를 읽고 git·gh 명령을 실행할 뿐 파일은 고치지 않는다. 판단이 작아 가장 낮은 등급(sonnet)으로.
      publisher: { tier: 'sonnet', effort: 'low', maxTurns: 30, maxBudgetUsd: 0.3, tools: ['Read', 'Grep', 'Glob', 'Bash'], readsProject: true },
      // ── 큰 회사 부서. 모두 파일은 쓰지 않는다(보고만). 기본은 sonnet(2026-11-21: 일반 플랜에서 opus 는 세션이 금방 찬다), 어려운 판단만 opus.
      // PM: 제품 요구 사항·우선순위·로드맵. 지금 제품을 읽고 웹에서 비슷한 서비스를 찾는다.
      pm: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      // 회계: 비용처리·분류·예산 대비. 레포의 CSV·엑셀 내보내기를 읽고 계산한다.
      accountant: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 클라우드 비용: aws ce 같은 읽기 명령을 직접 돌린다(바꾸는 명령은 도구 검사가 묻는다). 없으면 IaC 로 추정.
      finops: { tier: 'sonnet', effort: 'medium', maxTurns: 90, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 데이터 분석: 연결된 DB 가 있으면 읽기 전용 DB 도구로 쿼리를 직접 돌린다.
      analyst: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      dataengineer: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 법무: 약관·개인정보·라이선스. 법령은 웹에서 찾아 읽는다.
      legal: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      support: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      voc: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      sales: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      recruiter: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      // QA: 테스트 계획·회귀 체크리스트. 테스트를 돌려 볼 수 있지만 고치지 않는다.
      // 개발 자문부: 코드를 읽고 빌드·테스트 명령을 돌려 보며 설계·검토·출시를 자문한다. 파일은 쓰지 않는다(고치는 일은 작업 흐름).
      frontend: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      backend: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      ios: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      android: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      crossplatform: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 4, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      // 마케팅 세분화: 웹에서 채널·사례를 찾아 쓴다.
      content: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      performance: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      pr: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      // 사업 하나를 할 수 있는 회사(2026-11-19): 콘텐츠·디자인은 웹에서 사례를 찾아 쓰고, MD·커머스·물류는 표(주문·재고·원가)를 읽고 계산한다. 모두 파일은 쓰지 않는다.
      copywriter: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      video: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      productdesigner: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 3, tools: READ_TOOLS, readsProject: true },
      graphic: { tier: 'sonnet', effort: 'medium', maxTurns: 50, maxBudgetUsd: 2, tools: READ_TOOLS, readsProject: true },
      md: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      ecommerce: { tier: 'sonnet', effort: 'medium', maxTurns: 70, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      logistics: { tier: 'sonnet', effort: 'medium', maxTurns: 60, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
      qa: { tier: 'sonnet', effort: 'medium', maxTurns: 80, maxBudgetUsd: 3, tools: [...READ_TOOLS, 'Bash'], readsProject: true },
    });
  }

  withEnv(env: Readonly<Record<string, string | undefined>>): RoleSettingsDto {
    const next = { ...this.settings };
    const pinned = new Set(this.pinned);
    for (const role of MEMBER_ROLES) {
      const key = `RAUHA_ROLE_${role.toUpperCase()}`;
      const value = env[key];
      if (value === undefined || value.trim() === '') continue;
      const [tier, effort] = value.trim().split(':');
      if (!TIERS.includes(tier as ModelTier) || (effort !== undefined && !EFFORTS.includes(effort as Effort))) {
        throw new DomainError('INVALID_INPUT', `${key}: <${TIERS.join('|')}>[:<${EFFORTS.join('|')}>] 형식이어야 합니다.`);
      }
      next[role] = { ...next[role], tier: tier as ModelTier, ...(effort !== undefined ? { effort: effort as Effort } : {}) };
      pinned.add(role);
    }
    return new RoleSettingsDto(next, pinned, this.disabled);
  }

  /**
   * 팀 설정(사용자가 바꾼 것)을 얹는다. 규칙은 여기서 지킨다: 필수 팀원은 끌 수 없고, 도구는 아는 도구만, 모델 등급은 고르면 상태 머신의
   * 승격 배정보다 앞선다(고른 등급 그대로). 안 바꾼 칸은 기본값 그대로라 설정이 비어 있으면 동작이 달라지지 않는다.
   */
  withOverrides(overrides: RoleOverrides): RoleSettingsDto {
    const next = { ...this.settings };
    const pinned = new Set(this.pinned);
    const disabled = new Set(this.disabled);
    for (const role of MEMBER_ROLES) {
      const o = overrides[role];
      if (o === undefined) continue;
      if (o.enabled === false) {
        if (REQUIRED_ROLES.includes(role)) throw new DomainError('ROLE_REQUIRED', `${ROLE_INFO[role].name}은(는) 작업 흐름에 꼭 필요해서 끌 수 없습니다.`);
        disabled.add(role);
      }
      const unknown = o.tools?.find((t) => !ROLE_TOOLS.includes(t));
      if (unknown !== undefined) throw new DomainError('INVALID_INPUT', `${ROLE_INFO[role].name}: 알 수 없는 도구 ${unknown}`);
      const extra = o.extraInstruction?.trim() ?? '';
      if (extra.length > EXTRA_LIMIT) throw new DomainError('INVALID_INPUT', `${ROLE_INFO[role].name}: 추가 지시는 ${EXTRA_LIMIT}자까지입니다.`);
      next[role] = {
        ...next[role],
        ...(o.tier !== undefined ? { tier: o.tier } : {}),
        ...(o.effort !== undefined ? { effort: o.effort } : {}),
        ...(o.tools !== undefined ? { tools: [...o.tools] } : {}),
        ...(extra !== '' ? { extraInstruction: extra } : {}),
      };
      if (o.tier !== undefined) pinned.add(role);
    }
    return new RoleSettingsDto(next, pinned, disabled);
  }

  isEnabled(role: MemberRole): boolean {
    return !this.disabled.has(role);
  }

  private of(role: MemberRole): RoleSetting {
    if (this.disabled.has(role)) throw new DomainError('ROLE_DISABLED', `${ROLE_INFO[role].name}은(는) 꺼 둔 팀원이에요. 설정의 팀 설정에서 켤 수 있어요.`);
    return this.settings[role];
  }

  /** 모든 역할의 설정. 화면에 팀 구성을 보여 줄 때 쓴다. */
  entries(): readonly ({ readonly role: MemberRole } & RoleSetting)[] {
    return MEMBER_ROLES.map((role) => ({ role, ...this.settings[role] }));
  }

  get(role: MemberRole): RoleSetting {
    return this.of(role);
  }

  /**
   * 가벼운 질문("1+1은 얼마야?", 인사)에 답하는 설정: sonnet, 낮은 effort, 적은 턴, 읽기 도구만(웹·명령 없음).
   * 예전 haiku 였을 때 프로젝트 질문을 코드를 덜 읽고 추측으로 답해서 sonnet(low)로 올렸다.
   * 환경 변수로 답변 팀원 모델을 고정했으면 그 모델을 따른다.
   */
  lightAnswerer(): RoleSetting {
    const base = this.settings.answerer;
    if (this.pinned.has('answerer')) return base;
    return { ...base, tier: 'sonnet', effort: 'medium', maxTurns: 25, maxBudgetUsd: 0.5, tools: ['Read', 'Grep', 'Glob'], plugins: false };
  }

  /** "더 깊게"로 다시 묻는 답: 기본 답변보다 한 단계 위(opus). 사용자가 답변 팀원 모델을 고정했으면 그 모델을 따른다. */
  deeperAnswerer(): RoleSetting {
    const base = this.settings.answerer;
    if (this.pinned.has('answerer') || base.tier !== 'sonnet') return base;
    return { ...base, tier: 'opus', maxBudgetUsd: Math.max(base.maxBudgetUsd, 3) };
  }

  /** 분석의 설계·계획 호출: 설계 팀원을 effort high로. 환경 변수로 고정한 역할은 고정한 그대로. */
  forBlueprint(tier: ModelTier): RoleSetting {
    const base = this.forAssignment('designer', tier);
    return this.pinned.has('designer') ? base : { ...base, effort: 'high' };
  }

  /** 상태 머신이 배정한 모델로 부를 때의 설정. 환경 변수로 고정한 역할은 고정 모델을 쓴다. */
  forAssignment(role: MemberRole, tier: ModelTier): RoleSetting {
    const base = this.of(role);
    if (this.pinned.has(role) || tier === base.tier) return base;
    return { ...base, tier, ...ESCALATED[role]?.[tier] };
  }
}
