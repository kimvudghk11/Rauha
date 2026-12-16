import { DEFAULT_ASK_SHORTCUT, parseShortcut } from './screen-ask.js';
import { DEFAULT_PROTECTED_BRANCHES } from './approval-summary.js';
import { parseAutoSaveMode, type AutoSaveMode } from './auto-save.js';
import { ModelNames, ModelSettingsDto, type ModelTier } from '@rauha/core/jobs';
import { CHARACTER_SET_IDS, DEFAULT_CHARACTER_SET, toCharacterSetId, type CharacterSetId } from './character-set-ids.js';
import { GitAccounts, type GitAccount } from './my-work.js';
import { DEFAULT_LOCALE, parseLocale, type Locale } from './i18n.js';

/** 알림을 켜고 끄는 항목. 단계 넘어감은 기본 꺼짐이다. */
export interface NotifySettings {
  /** 내 허락·선택이 필요할 때 */
  readonly choice: boolean;
  /** 작업이 끝났을 때 */
  readonly done: boolean;
  /** 한도가 90%에 닿았을 때 */
  readonly limit: boolean;
  /** 작업 단계가 넘어갈 때 */
  readonly step: boolean;
}

export interface Settings {
  /** 일할 작업 폴더. 아직 안 골랐으면 null(첫 실행) */
  readonly workFolder: string | null;
  /** 이 폴더에서 일해도 된다고 허락했는지 */
  readonly folderApproved: boolean;
  /** 쓸 계정(프로필 이름). null이면 폴더 규칙에 맡긴다 */
  readonly account: string | null;
  /** 화면 언어(영어·한국어). 모르는 값은 영어 */
  readonly language: Locale;
  /** 채팅 배치: A 나란히, B 위아래, C 에이전트 창(왼쪽 목록 + 가운데) */
  readonly layout: 'A' | 'B' | 'C';
  /** 동시에 돌 작업 수(1~6). 바꾸면 다음 실행부터 적용된다. */
  readonly concurrency: number;
  readonly protectedBranches: readonly string[];
  readonly notify: NotifySettings;
  /** 첫 실행 안내를 마쳤는지 */
  readonly firstRunDone: boolean;
  /** GitHub에서 새 버전이 있는지 자동으로 확인할지(기본 켬) */
  readonly autoUpdateCheck: boolean;
  /** 블로그 글에서 일반 이름으로 바꿀 회사·서비스 이름(공개하면 안 되는 이름) */
  readonly blogNames: readonly string[];
  /** 분석 요청에서 조사 → 방향 비교 → 설계·계획 단계를 쓸지(기본 켬). 끄면 분석은 팀원 한 번 호출이다. */
  readonly analysisFlow: boolean;
  /** 내 Claude Code 지시(~/.claude/CLAUDE.md 와 그 @import)를 rauha 팀원에게도 걸지(기본 켬). 회사 룰을 Claude Code 처럼 따르게 */
  readonly useClaudeMd: boolean;
  /** 이 폴더들 아래에서 일할 때는 CLAUDE.md 를 걸지 않는다(개인 폴더에 회사 룰이 섞이지 않게) */
  readonly claudeMdOffFolders: readonly string[];
  /** 답답한 점을 올릴 내 개인 AWS: 프로필 이름(사용자가 직접 적은 것만, 기본 프로필을 대신 쓰지 않는다)·버킷·리전·개인 계정 번호. 키는 저장하지 않는다. */
  readonly awsProfile: string | null;
  readonly awsBucket: string | null;
  readonly awsRegion: string | null;
  readonly awsAccount: string | null;
  /** 캐릭터 테마(세트) id. 모르는 값은 기본(바다 친구들)이다. */
  readonly characterSet: CharacterSetId;
  /** 바탕화면 델피로 세울 캐릭터(역할 id): 테마마다 따로 고른다. 안 고른 테마는 지배인 자리(intake) */
  readonly deskPetRoles: Readonly<Partial<Record<CharacterSetId, string>>>;
  /** 델피 대화창 동그라미 프로필: 비면 바탕화면 캐릭터, 역할 id 면 그 캐릭터, data URL 이면 사용자가 올린 그림 */
  readonly chatAvatar: string | null;
  /** 델피 대화창 크기(내가 끌어 정한 것). 없으면 내용에 맞춰 자동 */
  readonly quickChatSize: { readonly width: number; readonly height: number } | null;
  /** 편집기 자동 저장(기본 끔) */
  readonly autoSave: AutoSaveMode;
  /** 최근에 쓴 작업 폴더(맨 앞이 가장 최근, 최대 5개). 고르는 것만 돕고, 열기 전 허락은 따로 받는다. */
  readonly recentFolders: readonly string[];
  /** 등급(sonnet·opus·fable)마다 부를 모델 ID. 계정마다 쓸 수 있는 모델이 달라 바꿀 수 있다. 이상한 값은 기본값으로 돌아간다. */
  readonly models: Readonly<Record<ModelTier, string>>;
  /** 이력서용 내 작업: "나"로 묶을 git 계정들(라벨 + 작성자 이메일). 회사 계정으로 옮긴 뒤에도 이전 커밋을 함께 센다 */
  readonly gitAccounts: readonly GitAccount[];
  /** 단축키로 화면을 찍어 떠 있는 질문 창에서 묻기(기본 켬) */
  readonly screenAsk: ScreenAskSettings;
  /** 하루 기억: 맨 앞 창의 앱·제목을 이 PC 에 7일(기본 끔) */
  readonly dayMemory: DayMemorySettings;
}

export interface DayMemorySettings {
  readonly enabled: boolean;
  /** 끄면 앱 이름만 */
  readonly titles: boolean;
  /** 기록하지 않을 앱 이름 */
  readonly excluded: readonly string[];
}

const EXCLUDED_MAX = 50;

export interface ScreenAskSettings {
  readonly enabled: boolean;
  /** Electron 단축키 글(parseShortcut 를 통과한 것) */
  readonly shortcut: string;
}

export const RECENT_FOLDERS_MAX = 5;

export const CONCURRENCY_MIN = 1;
export const CONCURRENCY_MAX = 6;
export const DEFAULT_CONCURRENCY = 3;

export const DEFAULT_SETTINGS: Settings = {
  workFolder: null,
  folderApproved: false,
  account: null,
  language: DEFAULT_LOCALE,
  // 새로 설치하면 에이전트 창(2026-11-23 사용자 요청: "agents window 느낌"). 전에 고른 A·B 는 그대로
  layout: 'C',
  concurrency: DEFAULT_CONCURRENCY,
  protectedBranches: DEFAULT_PROTECTED_BRANCHES,
  notify: { choice: true, done: true, limit: true, step: false },
  firstRunDone: false,
  autoUpdateCheck: true,
  blogNames: [],
  analysisFlow: true,
  useClaudeMd: true,
  claudeMdOffFolders: [],
  awsProfile: null,
  awsBucket: null,
  awsRegion: null,
  awsAccount: null,
  characterSet: DEFAULT_CHARACTER_SET,
  deskPetRoles: {},
  chatAvatar: null,
  quickChatSize: null,
  autoSave: 'off',
  recentFolders: [],
  models: ModelNames.defaults().toRecord(),
  gitAccounts: [],
  screenAsk: { enabled: true, shortcut: DEFAULT_ASK_SHORTCUT },
  dayMemory: { enabled: false, titles: true, excluded: [] },
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
export const BLOG_NAMES_MAX = 50;
const BLOG_NAME_LIMIT = 60;
/** 회사·서비스 이름 목록: 글자만, 공백 지우기, 겹침 없애기, 50개·이름당 60자까지 */
const names = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is string => typeof n === 'string').map((n) => n.trim().slice(0, BLOG_NAME_LIMIT)).filter((n) => n !== ''))].slice(0, BLOG_NAMES_MAX) : [];
/** 최근 폴더 목록: 글자만, 공백 지우기, 겹침 없애기, 앞에서 5개까지 */
const folders = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is string => typeof n === 'string').map((n) => n.trim()).filter((n) => n !== ''))].slice(0, RECENT_FOLDERS_MAX) : [];
/** 화면 보고 묻기: 켜기는 불린만, 단축키는 parseShortcut 을 통과한 것만(아니면 fallback) */
const screenAsk = (v: unknown, fallback: string): ScreenAskSettings => {
  const o = isObject(v) ? v : {};
  return { enabled: bool(o['enabled'], true), shortcut: parseShortcut(o['shortcut']) ?? fallback };
};
/** 하루 기억: 켜기·제목은 불린만, 제외 앱은 공백 지우고 대소문자 무시 겹침 없애고 50개까지 */
const dayMemory = (v: unknown): DayMemorySettings => {
  const o = isObject(v) ? v : {};
  const seen = new Set<string>();
  const excluded: string[] = [];
  for (const e of Array.isArray(o['excluded']) ? o['excluded'] : []) {
    if (typeof e !== 'string' || e.trim() === '' || seen.has(e.trim().toLowerCase())) continue;
    seen.add(e.trim().toLowerCase());
    excluded.push(e.trim().slice(0, 80));
  }
  return { enabled: bool(o['enabled'], false), titles: bool(o['titles'], true), excluded: excluded.slice(0, EXCLUDED_MAX) };
};
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/**
 * 파일이나 화면에서 온 값을 설정으로 바꾼다. 모르는 값·틀린 모양은 기본값으로 돌리고(깨진 설정 파일로 앱이 못 열리지 않게),
 * 동시 실행 수는 1~6으로 맞추며, 보호 브랜치는 공백을 지우고 겹침을 없앤다(비면 기본 목록).
 */
export function parseSettings(input: unknown): Settings {
  if (!isObject(input)) return DEFAULT_SETTINGS;
  const n = isObject(input['notify']) ? input['notify'] : {};
  const rawConcurrency = typeof input['concurrency'] === 'number' && Number.isFinite(input['concurrency']) ? Math.round(input['concurrency']) : DEFAULT_CONCURRENCY;
  const branches = Array.isArray(input['protectedBranches']) ? [...new Set(input['protectedBranches'].filter((b): b is string => typeof b === 'string').map((b) => b.trim()).filter((b) => b !== ''))] : [];
  return {
    workFolder: text(input['workFolder']),
    folderApproved: bool(input['folderApproved'], false),
    account: text(input['account']),
    language: parseLocale(input['language']),
    layout: input['layout'] === 'B' ? 'B' : input['layout'] === 'A' ? 'A' : 'C',
    concurrency: Math.min(CONCURRENCY_MAX, Math.max(CONCURRENCY_MIN, rawConcurrency)),
    protectedBranches: branches.length > 0 ? branches : DEFAULT_PROTECTED_BRANCHES,
    notify: {
      choice: bool(n['choice'], DEFAULT_SETTINGS.notify.choice),
      done: bool(n['done'], DEFAULT_SETTINGS.notify.done),
      limit: bool(n['limit'], DEFAULT_SETTINGS.notify.limit),
      step: bool(n['step'], DEFAULT_SETTINGS.notify.step),
    },
    firstRunDone: bool(input['firstRunDone'], false),
    autoUpdateCheck: bool(input['autoUpdateCheck'], true),
    blogNames: names(input['blogNames']),
    analysisFlow: bool(input['analysisFlow'], true),
    useClaudeMd: bool(input['useClaudeMd'], true),
    claudeMdOffFolders: folders(input['claudeMdOffFolders']),
    awsProfile: text(input['awsProfile']),
    awsBucket: text(input['awsBucket']),
    awsRegion: text(input['awsRegion']),
    awsAccount: text(input['awsAccount']),
    characterSet: toCharacterSetId(input['characterSet']),
    deskPetRoles: deskPetRoles(input['deskPetRoles']),
    chatAvatar: chatAvatar(input['chatAvatar']),
    quickChatSize: quickChatSize(input['quickChatSize']),
    autoSave: parseAutoSaveMode(input['autoSave']),
    recentFolders: folders(input['recentFolders']),
    models: ModelSettingsDto.from(input['models']).toRecord(),
    gitAccounts: GitAccounts.from(input['gitAccounts']).list,
    screenAsk: screenAsk(input['screenAsk'], DEFAULT_SETTINGS.screenAsk.shortcut),
    dayMemory: dayMemory(input['dayMemory']),
  };
}

/** 테마 id → 역할 id. 모르는 테마·모양이 이상한 역할은 버린다(그리기 쪽이 모르는 역할은 지배인으로 되돌린다) */
function deskPetRoles(v: unknown): Readonly<Partial<Record<CharacterSetId, string>>> {
  if (!isObject(v)) return {};
  const out: Partial<Record<CharacterSetId, string>> = {};
  for (const id of CHARACTER_SET_IDS) {
    const role = Object.hasOwn(v, id) ? v[id] : undefined;
    if (typeof role === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(role)) out[id] = role;
  }
  return out;
}

/** 50~4000 사이 너비·높이 한 쌍만(화면에 맞추는 건 창을 열 때) */
function quickChatSize(v: unknown): { width: number; height: number } | null {
  if (!isObject(v)) return null;
  const { width, height } = v;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 50 && n <= 4000;
  return ok(width) && ok(height) ? { width: Math.round(width), height: Math.round(height) } : null;
}

/** 역할 id 이거나 200KB 아래의 png·jpeg·webp 그림만(svg 는 스크립트가 들 수 있어 받지 않는다) */
function chatAvatar(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (/^[a-z][a-z0-9-]{0,31}$/.test(v)) return v;
  return v.length <= 200_000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;
}

/**
 * 일부만 바꾼다. 합친 뒤 다시 parseSettings를 거쳐 값을 바로잡는다.
 * 작업 폴더를 새 값으로 바꾸면 최근 폴더 맨 앞에 올린다. 최근 목록은 patch로 직접 바꾸지 못한다(forgetRecentFolder만 지운다).
 */
export function updateSettings(current: Settings, patch: Partial<Omit<Settings, 'notify'>> & { notify?: Partial<NotifySettings> }): Settings {
  const parsed = parseSettings({ ...current, ...patch, notify: { ...current.notify, ...patch.notify }, recentFolders: current.recentFolders });
  // 이상한 단축키로 바꾸려 하면 기본값이 아니라 지금 단축키를 그대로 둔다
  const merged = patch.screenAsk === undefined ? parsed : { ...parsed, screenAsk: screenAsk(patch.screenAsk, current.screenAsk.shortcut) };
  const picked = merged.workFolder;
  if (picked === null || picked === current.workFolder) return merged;
  return { ...merged, recentFolders: [picked, ...merged.recentFolders.filter((p) => p !== picked)].slice(0, RECENT_FOLDERS_MAX) };
}

/** 최근 폴더 목록에서 하나를 뺀다(사라진 폴더 정리). 지금 작업 폴더는 건드리지 않는다. */
export function forgetRecentFolder(current: Settings, path: string): Settings {
  return { ...current, recentFolders: current.recentFolders.filter((p) => p !== path) };
}

/** 한도 막대 색: 70% 노랑, 90% 빨강, 그 아래 초록 */
export function limitTone(percent: number): 'green' | 'yellow' | 'red' {
  return percent >= 90 ? 'red' : percent >= 70 ? 'yellow' : 'green';
}

/** 지금 폴더에서 일해도 되는 상태인지(폴더를 골랐고 허락했다) */
export const canWork = (s: Settings): boolean => s.workFolder !== null && s.folderApproved;

/** 지금 작업 폴더에서 CLAUDE.md 를 걸지. 꺼 뒀거나 끄기 폴더 아래(이름만 비슷한 폴더는 아님)면 걸지 않는다 */
export function claudeMdApplies(s: Pick<Settings, 'useClaudeMd' | 'claudeMdOffFolders'>, workDir: string): boolean {
  if (!s.useClaudeMd) return false;
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const dir = norm(workDir);
  return !s.claudeMdOffFolders.some((f) => dir === norm(f) || dir.startsWith(`${norm(f)}/`));
}
