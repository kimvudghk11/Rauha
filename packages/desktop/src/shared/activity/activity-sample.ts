import { scrub } from '../record-book.js';

/** 맨 앞 창 하나(앱 이름 + 창 제목). 제목이 빈 글이면 앱만 남긴 것 */
export interface ActivitySample {
  readonly app: string;
  readonly title: string;
}

export interface ActivityOptions {
  /** 창 제목도 남길지(끄면 앱 이름만) */
  readonly titles: boolean;
  /** 기록하지 않을 앱 이름 */
  readonly excluded: readonly string[];
}

export const TITLE_MAX = 120;

/** 비밀번호 관리자: 아예 적지 않는다 */
const VAULTS = ['1password', 'bitwarden', 'keepass', 'keepassxc', 'lastpass', 'keychain access', '키체인 접근', 'dashlane', 'enpass'];
/** rauha 자신(개발 실행은 Electron) */
const SELF = ['rauha', 'electron'];
const PRIVATE = /InPrivate|Incognito|시크릿|Private Browsing|비공개 창/i;
/** 브라우저 창 제목 끝의 " - Google Chrome" 같은 꼬리 */
const BROWSER_TAIL = /\s+[-—–]\s+(?:Google Chrome|Chrome|Microsoft[\s​]*Edge|Mozilla Firefox|Firefox|Safari|Whale|Naver Whale|Brave|Arc|Opera)\s*$/iu;

const NAMES: Readonly<Record<string, string>> = {
  chrome: 'Chrome',
  'google chrome': 'Chrome',
  msedge: 'Edge',
  'microsoft edge': 'Edge',
  firefox: 'Firefox',
  code: 'VS Code',
  'visual studio code': 'VS Code',
  slack: 'Slack',
  teams: 'Teams',
  'ms-teams': 'Teams',
  'microsoft teams': 'Teams',
  zoom: 'Zoom',
  'zoom.us': 'Zoom',
  kakaotalk: 'KakaoTalk',
  notion: 'Notion',
  idea64: 'IntelliJ IDEA',
  outlook: 'Outlook',
};

const bare = (name: string): string => name.trim().replace(/\.exe$/i, '').toLowerCase();

export class ActivitySampleDto {
  private constructor() {}

  /** 창 읽기가 준 날것의 값 → 남길 것. 남기면 안 되는 창이면 null */
  static from(raw: unknown, opts: ActivityOptions): ActivitySample | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r['app'] !== 'string' || r['app'].trim() === '') return null;
    const key = bare(r['app']);
    if (VAULTS.includes(key) || SELF.includes(key) || opts.excluded.some((e) => bare(e) === key)) return null;
    const app = NAMES[key] ?? r['app'].trim().replace(/\.exe$/i, '');
    const rawTitle = typeof r['title'] === 'string' ? r['title'] : '';
    if (!opts.titles || PRIVATE.test(rawTitle)) return { app, title: '' };
    const flat = scrub(rawTitle).replace(/\s+/g, ' ').trim();
    let title = flat;
    while (BROWSER_TAIL.test(title)) title = title.replace(BROWSER_TAIL, '').trim();
    return { app, title: [...title].slice(0, TITLE_MAX).join('').trim() };
  }
}
