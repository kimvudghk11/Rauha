import { SCREEN_PERMISSION_HINT } from '../shared/screen-ask.js';
import { limitTone, type Settings } from '../shared/settings.js';
import type { AccountsView, AuthApi, DiagnosticsResult, SettingsPatch, UsageView, UsageWindowView } from '../shared/ipc.js';
import { el } from './dom.js';
import { keepScroll } from './keep-scroll.js';
import type { UpdateView } from '../shared/update-record.js';
import { installStateText, isInstallBusy } from '../shared/update-install.js';
import { checkedText, GATEKEEPER_NOTE } from './update-text.js';
import type { UpdateFeed } from './update-view.js';
import { createLoginControl } from './login-view.js';
import { usageTooltip, type UsageFeed } from './usage-feed.js';
import { diagnosticsText } from './diagnostics-text.js';
import { CHARACTER_SETS, characterSetById } from './character-sets/index.js';
import { CHARACTER_ROLES, setSprite, type CharacterRole } from './characters.js';
import { select } from './todo-parts.js';
import { AUTO_SAVE_MODES, autoSaveLabel, parseAutoSaveMode } from '../shared/auto-save.js';
import { buildRecentFolders } from './recent-folders-view.js';
import { ask } from './code-dialog.js';
import { buildThemePicker } from './character-theme-picker.js';
import { buildModels } from './models-view.js';
import { buildStyle, type StyleApi } from './style-view.js';
import { LOCALES, LOCALE_NAMES, parseLocale, setLocale, t } from '../shared/i18n.js';

export interface SettingsApi {
  get(): Promise<Settings>;
  /** 내 말에서 배운 답변 취향(없으면 그 구역을 그리지 않는다) */
  style?: StyleApi;
  update(patch: SettingsPatch): Promise<Settings>;
  usage(): Promise<UsageView | null>;
  /** 상태 줄과 같은 한도 값(없으면 설정을 열 때 받은 값만 보인다) */
  usageFeed?: UsageFeed;
  accounts(): Promise<AccountsView>;
  pickFolder(): Promise<string | null>;
  /** 최근 작업 폴더 확인·빼기(없으면 최근 목록을 그리지 않는다) */
  recent?: { status(): Promise<Readonly<Record<string, boolean>>>; forget(path: string): Promise<unknown> };
  /** 앱 안 Claude 로그인(없으면 로그인 칸을 그리지 않는다) */
  auth?: AuthApi;
  /** 새 버전 알림(없으면 그 구역을 그리지 않는다) */
  updates?: { readonly feed: UpdateFeed; check(): Promise<unknown>; install(): Promise<unknown> };
  /** 팀 설정(팀원 전체). 없으면 그 구역을 그리지 않는다. */
  team?: { build(): { readonly root: HTMLElement; repaint(): void } };
  /** 커넥터·MCP·플러그인은 확장 탭으로 옮겼다: 설정에는 그리로 가는 단추만 */
  openExtensions?: () => void;
  /** 캐릭터 테마가 바뀌었을 때(화면의 캐릭터에 바로 반영) */
  onCharacterSet?: (id: string) => void;
  /** 진단 정보 복사(없으면 도움말 구역을 그리지 않는다) */
  diagnostics?: () => Promise<DiagnosticsResult>;
  /** 하루 기억 보기·지우기(없으면 그 버튼을 그리지 않는다) */
  dayMemory?: { today(): Promise<readonly string[]>; clear(): Promise<void>; open(): Promise<void> };
}

/** 초기화 시각을 "오늘 오후 3:20" 같은 짧은 글로(모르면 빈 글) */
export function resetText(iso: string | null, now = new Date()): string {
  if (iso === null) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const sameDay = at.toDateString() === now.toDateString();
  return sameDay ? t('Today {time}', { time }) :`${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${time}`;
}

/** 한도 막대 하나(돈은 보이지 않고 %만 보인다). 색은 70% 노랑, 90% 빨강. */
export function limitBar(label: string, w: UsageWindowView | null): HTMLElement {
  const row = el('div', 'limit');
  row.appendChild(el('span', 'lbl', label));
  const bar = el('span', 'bar');
  const fill = el('i');
  if (w !== null) {
    const pct = Math.max(0, Math.min(100, Math.round(w.percent)));
    fill.style.width = `${pct}%`;
    fill.className = limitTone(pct);
    row.append(bar, el('span', 'pct', `${pct}%`), el('span', 'dim', w.resetsAt !== null ? t('Resets {time}', { time: resetText(w.resetsAt) }) : ''));
  } else {
    row.append(bar, el('span', 'dim', t('Not read yet')));
  }
  // 못 읽었으면 빈 막대로 둔다(채우지 않으면 초록 가득이 아니라 빈 회색)
  if (w !== null) bar.appendChild(fill);
  return row;
}

/** Settings 탭: 계정·한도 / 작업 폴더 / 알림 / 화면 / 권한 / 정보 저장·캐릭터(곧) */
/**
 * 설정 화면 틀: 왼쪽 칸 목록 | 오른쪽 칸들(폭 제한). 칸 목록을 누르면 그 칸으로 스크롤하고, 스크롤하면 보고 있는 칸에 불이 들어온다.
 * 넓은 창에서 라벨과 오른쪽 끝 선택칸이 1000px 넘게 떨어져 줄을 따라 읽기 어려웠다. 좁은 창(s/xs)에서는 목록을 숨긴다(CSS).
 */
/** 마지막 칸이 짧아도 맨 위까지 올라올 수 있게 칸들 아래에 둘 빈 자리(px). 이게 없으면 아래쪽 칸 이름을 눌러도 그 칸이 위에 닿지 못한다 */
export function endSpace(viewportHeight: number, lastPaneHeight: number): number {
  return Math.max(0, Math.round(viewportHeight - lastPaneHeight));
}

export function withSectionNav(page: DocumentFragment, scroller: HTMLElement): DocumentFragment {
  const panes = [...page.children].filter((n): n is HTMLElement => n instanceof HTMLElement && n.classList.contains('sec'));
  if (panes.length < 2) return page;
  const layout = el('div', 'set-layout');
  const nav = el('nav', 'set-nav');
  nav.setAttribute('aria-label', t('Settings sections'));
  const col = el('div', 'set-col');
  const items = panes.map((pane) => {
    const b = el('button', 'set-nav-item', pane.querySelector(':scope > .ph')?.textContent ?? '');
    b.type = 'button';
    b.addEventListener('click', () => pane.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    return b;
  });
  nav.append(...items);
  // 칸들은 머리(.rhead) 바로 뒤 자리에서 오른쪽 열로 옮긴다
  panes[0]!.before(layout);
  col.append(...panes);
  layout.append(nav, col);
  const mark = (): void => {
    const top = scroller.getBoundingClientRect().top + 48;
    let on = 0;
    panes.forEach((p, i) => {
      if (p.getBoundingClientRect().top <= top) on = i;
    });
    items.forEach((b, i) => b.classList.toggle('on', i === on));
    // 목록이 창보다 길면 목록 안에서도 지금 칸이 보이게 한다
    const cur = items[on];
    if (cur !== undefined && (cur.offsetTop < nav.scrollTop || cur.offsetTop + cur.offsetHeight > nav.scrollTop + nav.clientHeight)) nav.scrollTop = cur.offsetTop - nav.clientHeight / 2;
  };
  const space = (): void => {
    col.style.paddingBottom = `${endSpace(scroller.clientHeight, panes[panes.length - 1]!.offsetHeight)}px`;
  };
  new ResizeObserver(() => (space(), mark())).observe(scroller);
  scroller.onscroll = mark;
  requestAnimationFrame(() => (space(), mark()));
  return page;
}

export function buildSettings(api: SettingsApi, onLayout: (layout: 'A' | 'B' | 'C') => void) {
  const root = el('section', 'settings');
  const section = (title: string, ...children: HTMLElement[]) => {
    const pane = el('div', 'pane sec');
    pane.append(el('div', 'ph', title), ...children);
    return pane;
  };
  const row = (label: string, control: HTMLElement) => {
    const r = el('label', 'srow');
    r.append(el('span', 'lbl', label), control);
    return r;
  };

  let unsubscribe: (() => void) | null = null;
  /** 명령(/team)이 바로 갈 칸 */
  let teamPane: HTMLElement | null = null;
  /** 가장 최근 다시 그리기(칸으로 가기는 그게 끝난 뒤에 한다) */
  let painted: Promise<void> = Promise.resolve();
  let unsubscribeUsage: (() => void) | null = null;

  // 스스로 늦게 채워지는 칸(로그인 확인·답변 취향·팀원 목록)은 한 번만 만들어 다시 그릴 때도 그대로 옮겨 단다.
  // 다시 만들면 빈 칸이 먼저 보였다가 채워지면서 화면이 깜빡이고 높이가 튄다.
  const loginControl = api.auth === undefined ? null : createLoginControl(api.auth, { onSuccess: () => void api.usage().then(() => undefined) });
  const styleParts = api.style === undefined ? null : buildStyle(api.style);
  const team = api.team?.build() ?? null;

  /**
   * 설정을 다시 읽어 그린다. 새 화면은 붙이기 전에 다 만들어 두고 한 번에 바꿔 끼우며, 보던 스크롤 자리를 지킨다
   * (지우고 기다렸다 다시 그리면 한 번 하얗게 깜빡인다).
   */
  async function render(): Promise<void> {
    const loaded = await Promise.all([api.get(), api.usage(), api.accounts()]).catch((error: unknown) => {
      root.replaceChildren(el('div', 'err pad', t('Could not load settings: {message}', { message: error instanceof Error ? error.message : String(error) })));
      return null;
    });
    if (loaded === null) return;
    // 다시 쓰는 칸을 새 화면으로 옮기기 전에 읽는다(옮기면 높이가 줄어 스크롤이 깎인다)
    const restoreScroll = keepScroll(root);
    const [s, usage, accounts] = loaded;
    // 글은 그릴 때 지금 언어로 만든다. 언어 바꾸기는 저장한 뒤 이 화면을 다시 그리는 것으로 끝난다
    setLocale(s.language);
    unsubscribe?.();
    unsubscribe = null;
    unsubscribeUsage?.();
    unsubscribeUsage = null;
    const page = document.createDocumentFragment();
    const head = el('div', 'rhead');
    head.appendChild(el('b', undefined, t('Settings')));
    page.appendChild(head);

    // 화면 언어
    const language = el('select');
    for (const code of LOCALES) language.appendChild(new Option(LOCALE_NAMES[code], code));
    language.value = s.language;
    language.addEventListener('change', () => void api.update({ language: parseLocale(language.value) }).then(render));
    page.appendChild(
      section(
        t('Language'),
        row(t('Display language'), language),
        el('div', 'hint pad', t('Changes this screen right away. The other screens switch to the new language the next time you open the app, and screens not translated yet stay in English.')),
      ),
    );

    // 계정·한도
    const account = el('select');
    account.appendChild(new Option(t('Follow folder rules'), ''));
    for (const n of accounts.names) account.appendChild(new Option(n, n));
    account.value = s.account ?? '';
    // 계정을 바꾸면 로그인 상태와 한도만 그 계정 것으로 다시 읽는다(나머지 화면은 그대로)
    account.addEventListener('change', () =>
      void api.update({ account: account.value === '' ? null : account.value }).then(() => {
        void loginControl?.refresh();
        void api.usage().then((view) => paintLimits(view, api.usageFeed?.current()?.readAt ?? null));
      }),
    );
    const limits = el('div', 'limits');
    const paintLimits = (view: UsageView | null, readAt: number | null): void => {
      limits.replaceChildren(limitBar(t('Session (5h)'), view?.session ?? null), limitBar(t('This week'), view?.weekly ?? null), el('div', 'hint pad', usageTooltip(view === null ? null : { session: view.session, weekly: view.weekly, readAt })));
    };
    paintLimits(usage, api.usageFeed?.current()?.readAt ?? null);
    if (api.usageFeed !== undefined) {
      const stop = api.usageFeed.subscribe((view) => (limits.isConnected ? paintLimits(view, view.readAt) : stop()));
      unsubscribeUsage = stop;
    }
    const login = loginControl === null ? [] : [loginControl.root];
    page.appendChild(section(t('Account · Limits'), ...login, row(t('Account to use'), account), limits, el('div', 'hint pad', t('One account is one Claude Code config folder. You log in in the browser; tokens are never read.'))));

    // 작업 폴더
    const change = el('button', 'btn', t('Change'));
    change.addEventListener('click', () => void api.pickFolder().then((p) => (p === null ? undefined : api.update({ workFolder: p, folderApproved: true }).then(render))));
    const recent = api.recent;
    const recentList =
      recent === undefined
        ? []
        : [
            buildRecentFolders({
              folders: s.recentFolders,
              current: s.workFolder,
              status: () => recent.status(),
              forget: (p) => recent.forget(p),
              // 고르면 폴더 고르기 창 뒤와 같은 허락을 묻는다(허락 없이 작업 폴더를 바꾸지 않는다)
              choose: (path) =>
                void ask(t('Allow work in this folder?'), path, [{ id: 'allow', label: t('Allow'), kind: 'primary' }, { id: 'cancel', label: t('Cancel') }], [t('Teammates can read and edit files inside. Risky actions still ask each time.')]).then((answer) =>
                  answer === 'allow' ? api.update({ workFolder: path, folderApproved: true }).then(render) : undefined,
                ),
            }),
          ];
    page.appendChild(section(t('Work folder'), row(s.workFolder ?? t('Not chosen yet'), change), ...recentList));

    // 편집기: 자동 저장
    const autoSave = el('select');
    for (const mode of AUTO_SAVE_MODES) autoSave.appendChild(new Option(autoSaveLabel(mode), mode));
    autoSave.value = s.autoSave;
    autoSave.addEventListener('change', () => void api.update({ autoSave: parseAutoSaveMode(autoSave.value) }));
    page.appendChild(section(t('Editor'), row(t('Auto save'), autoSave), el('div', 'hint pad', t('Saves open files in the Repo tab for you. Read-only files and secret files are never saved, and a file that changed on disk is left for you to decide.'))));

    // 알림
    const toggles = [['choice', 'When I need to allow or choose'], ['done', 'When a job finishes or stops on its own'], ['limit', 'When a limit reaches 90% and when it runs out'], ['step', 'When a job moves to the next step (off by default)']] as const;
    const notify = toggles.map(([key, label]) => {
      const box = el('input');
      box.type = 'checkbox';
      box.checked = s.notify[key];
      box.addEventListener('change', () => void api.update({ notify: { [key]: box.checked } }));
      return row(t(label), box);
    });
    page.appendChild(section(t('Notifications'), ...notify));

    // 새 버전: 현재 버전 · 확인 · 마지막 확인 · 자동 확인
    if (api.updates !== undefined) {
      const { feed, check } = api.updates;
      const version = el('span', 'lbl');
      const button = el('button', 'btn', t('Check for updates'));
      button.addEventListener('click', () => void check());
      const status = el('div', 'dim pad');
      const installNow = el('button', 'btn primary', t('Update now'));
      installNow.hidden = true;
      installNow.addEventListener('click', () => void api.updates?.install());
      const auto = el('input');
      auto.type = 'checkbox';
      auto.checked = s.autoUpdateCheck;
      auto.addEventListener('change', () => void api.update({ autoUpdateCheck: auto.checked }));
      const head = el('div', 'srow');
      head.append(version, button, installNow);
      const paint = (view: UpdateView | null): void => {
        version.textContent = t('Current version {version}', { version: view?.current ?? '' });
        button.disabled = view?.checking === true;
        const busy = view !== null && isInstallBusy(view.install);
        installNow.hidden = !(view?.canInstall === true && view.newer);
        installNow.disabled = busy;
        installNow.textContent = busy && view !== null ? installStateText(view.install) : t('Update now');
        status.replaceChildren(...(view?.checking === true ? [el('span', 'spinner')] : []), view === null ? '' : checkedText(view, resetText(view.checkedAt)));
        status.classList.toggle('err', view?.failed === true);
      };
      paint(feed.current());
      unsubscribe = feed.subscribe(paint);
      page.appendChild(section(t('New version'), head, status, row(t('Check automatically (every 6 hours)'), auto), el('div', 'hint pad', GATEKEEPER_NOTE)));
    }

    // 화면
    const layout = el('select');
    layout.append(new Option(t('Agents (list + conversation)'), 'C'), new Option(t('Side by side (A)'), 'A'), new Option(t('Stacked (B)'), 'B'));
    layout.value = s.layout;
    layout.addEventListener('change', () => {
      const next = layout.value === 'B' ? 'B' : layout.value === 'A' ? 'A' : 'C';
      void api.update({ layout: next });
      onLayout(next);
    });
    page.appendChild(section(t('Display'), row(t('Chat layout'), layout), el('div', 'hint pad', t('When the window is narrow, the layout switches to stacked or main-only automatically.'))));

    // 화면 보고 묻기: 단축키로 화면을 한 장 찍어 떠 있는 질문 창에서 묻는다
    const askOn = el('input');
    askOn.type = 'checkbox';
    askOn.checked = s.screenAsk.enabled;
    const askKey = el('input');
    askKey.value = s.screenAsk.shortcut;
    askKey.spellcheck = false;
    // 이상한 단축키는 main 이 받지 않으니 돌아온 값으로 다시 그린다
    const saveAsk = () => void api.update({ screenAsk: { enabled: askOn.checked, shortcut: askKey.value } }).then((next) => (askKey.value = next.screenAsk.shortcut));
    askOn.addEventListener('change', saveAsk);
    askKey.addEventListener('change', saveAsk);
    const mac = navigator.userAgent.includes('Mac');
    page.appendChild(
      section(
        t('Screen ask'),
        row(t('Ask about my screen with a shortcut'), askOn),
        row(t('Shortcut (e.g. CommandOrControl+Shift+Space)'), askKey),
        el('div', 'hint pad', t('Pressing the shortcut takes one picture of the screen under your mouse and opens a small question box. You see the picture before sending and can remove it. It is deleted when the answer is done.')),
        ...(mac ? [el('div', 'hint pad', SCREEN_PERMISSION_HINT)] : []),
      ),
    );

    // 하루 기억: 맨 앞 창의 앱·제목(기본 끔). 켤 때 main 이 한 번 묻는다
    const dayOn = el('input');
    dayOn.type = 'checkbox';
    dayOn.checked = s.dayMemory.enabled;
    const dayTitles = el('input');
    dayTitles.type = 'checkbox';
    dayTitles.checked = s.dayMemory.titles;
    const dayExcluded = el('textarea');
    dayExcluded.rows = 3;
    dayExcluded.placeholder = t('One app per line (e.g. KakaoTalk)');
    dayExcluded.value = s.dayMemory.excluded.join('\n');
    const saveDay = () =>
      void api.update({ dayMemory: { enabled: dayOn.checked, titles: dayTitles.checked, excluded: dayExcluded.value.split('\n') } }).then((next) => {
        dayOn.checked = next.dayMemory.enabled;
        dayExcluded.value = next.dayMemory.excluded.join('\n');
      });
    dayOn.addEventListener('change', saveDay);
    dayTitles.addEventListener('change', saveDay);
    dayExcluded.addEventListener('change', saveDay);
    const dayList = el('pre', 'hint pad day-log');
    dayList.hidden = true;
    const dayButtons = el('div', 'row-actions');
    const dm = api.dayMemory;
    if (dm !== undefined) {
      const show = el('button', 'btn sm', t("Today's log"));
      show.addEventListener('click', () =>
        void dm.today().then((lines) => {
          dayList.textContent = lines.length === 0 ? t('Nothing recorded today.') : lines.join('\n');
          dayList.hidden = false;
        }),
      );
      const clear = el('button', 'btn sm danger', t('Clear log'));
      clear.addEventListener('click', () => {
        if (!confirm(t('Delete all day memory records on this computer?'))) return;
        void dm.clear().then(() => {
          dayList.textContent = t('Deleted.');
          dayList.hidden = false;
        });
      });
      const open = el('button', 'btn sm', t('Open folder'));
      open.addEventListener('click', () => void dm.open());
      dayButtons.append(show, clear, open);
    }
    page.appendChild(
      section(
        t('Day memory'),
        row(t('Remember the app and window title in front (every 30 s)'), dayOn),
        row(t('Keep window titles (off: app names only)'), dayTitles),
        row(t('Apps to skip'), dayExcluded),
        el('div', 'hint pad', t('Kept on this computer for 7 days. No screenshots, keystrokes or web addresses. Private windows keep no title, password managers are skipped. When you ask for a standup or what you did today, rauha adds this log and your meeting notes to your git work.')),
        dayButtons,
        dayList,
      ),
    );

    // 권한
    const branches = el('input');
    branches.value = s.protectedBranches.join(', ');
    branches.addEventListener('change', () => void api.update({ protectedBranches: branches.value.split(',').map((b) => b.trim()) }).then(render));
    const concurrency = el('input');
    concurrency.type = 'number';
    concurrency.min = '1';
    concurrency.max = '6';
    concurrency.value = String(s.concurrency);
    concurrency.addEventListener('change', () => void api.update({ concurrency: Number(concurrency.value) }).then(render));
    page.appendChild(section(t('Permissions'), row(t('Protected branches (comma-separated)'), branches), row(t('Jobs running at once (from next launch)'), concurrency)));

    // 분석: 조사 → 방향 비교 → 설계·계획 단계를 쓸지
    const flow = el('input');
    flow.type = 'checkbox';
    flow.checked = s.analysisFlow;
    flow.addEventListener('change', () => void api.update({ analysisFlow: flow.checked }));
    page.appendChild(section(t('Analysis'), row(t('Use analysis steps (research → compare → design/plan)'), flow), el('div', 'hint pad', t('Used only for requests that ask for causes, risks or approaches. When off, analysis is a single teammate call with no question cards. Applies from the next request.'))));

    // 내 Claude Code 지시(~/.claude/CLAUDE.md 와 그 @import)를 rauha 팀원에게도 건다
    const claudeMd = el('input');
    claudeMd.type = 'checkbox';
    claudeMd.checked = s.useClaudeMd;
    claudeMd.addEventListener('change', () => void api.update({ useClaudeMd: claudeMd.checked }));
    page.appendChild(section(t('Claude Code setup'), row(t('Follow my ~/.claude/CLAUDE.md (and its @imports)'), claudeMd), el('div', 'hint pad', t('Rules you load into Claude Code, such as a team rules repo imported with @path, apply to rauha too. rauha only reads these files.'))));

    // 모델 이름: 등급마다 부를 모델 ID(계정마다 쓸 수 있는 모델이 다르다)
    page.appendChild(section(t('Models'), ...buildModels(s.models, (models) => api.update({ models }).then(render))));
    if (styleParts !== null) page.appendChild(section(t('Your style'), ...styleParts.parts));

    // 캐릭터 컨셉: 드롭다운으로 고르면 모든 역할의 그림이 한 번에 바뀌고, 무대 5칸에서 대표 캐릭터가 움직인다
    const deskRoleBox = el('div');
    const paintDeskRole = (next: Settings): void => {
      const set = characterSetById(next.characterSet);
      const roleSelect = select(
        CHARACTER_ROLES.map((r) => [r, setSprite(set, r).name] as const),
        (next.deskPetRoles[next.characterSet] ?? 'intake') as CharacterRole,
        (role) => void api.update({ deskPetRoles: { ...next.deskPetRoles, [next.characterSet]: role } }).then(paintDeskRole),
      );
      roleSelect.setAttribute('aria-label', t('Desktop character'));
      deskRoleBox.replaceChildren(row(t('Desktop character (this concept)'), roleSelect), chatAvatarRow(next, set));
    };
    // 델피 대화창 동그라미 프로필: 바탕화면 캐릭터(기본)·다른 캐릭터·내 그림
    const chatAvatarRow = (next: Settings, set: ReturnType<typeof characterSetById>): HTMLElement => {
      const file = el('input');
      file.type = 'file';
      file.accept = 'image/png,image/jpeg,image/webp';
      file.hidden = true;
      file.addEventListener('change', () => {
        const f = file.files?.[0];
        if (f !== undefined) void squareImage(f).then((src) => api.update({ chatAvatar: src })).then(paintDeskRole);
      });
      const current = next.chatAvatar === null ? 'desk' : next.chatAvatar.startsWith('data:') ? 'image' : next.chatAvatar;
      const pick = select<string>(
        [['desk', t('Same as desktop character')], ...CHARACTER_ROLES.map((r) => [r, setSprite(set, r).name] as const), ...(current === 'image' ? [['image', t('My picture')] as const] : [])],
        current,
        (v) => { if (v !== 'image') void api.update({ chatAvatar: v === 'desk' ? null : v }).then(paintDeskRole); },
      );
      pick.setAttribute('aria-label', t('Chat window profile'));
      const upload = el('button', 'btn', t('Upload picture…'));
      upload.type = 'button';
      upload.addEventListener('click', () => file.click());
      const box = el('div', 'limit');
      box.append(pick, upload, file);
      return row(t('Chat window profile (right-click the character)'), box);
    };
    paintDeskRole(s);
    const picker = buildThemePicker(s.characterSet, (id) => void api.update({ characterSet: id }).then((next) => {
      api.onCharacterSet?.(next.characterSet);
      paintDeskRole(next);
    }));
    page.appendChild(section(t('Character theme'), picker, deskRoleBox, el('div', 'hint pad', t('{count} concepts. Changing it switches all teammates at once. Characters you picked per teammate in Team settings stay as they are.', { count: CHARACTER_SETS.length }))));

    if (api.openExtensions !== undefined) {
      const go = el('button', 'btn', t('Open Extensions'));
      go.addEventListener('click', () => api.openExtensions?.());
      page.appendChild(section(t('Connectors, MCP & plugins'), el('div', 'hint pad', t('These moved to the Extensions tab (puzzle icon on the left): connect Notion · Confluence · other MCP servers, and install Claude Code plugins.')), go));
    }
    if (team !== null) page.appendChild((teamPane = section(t('Team settings'), team.root)));
    page.appendChild(section(t('Data storage'), el('div', 'dim pad', t('Records are stored only on this computer for now (Records tab). Sending summaries to your AWS (S3) will open later.'))));
    if (api.diagnostics !== undefined) {
      const run = api.diagnostics;
      const copy = el('button', 'btn', t('Copy diagnostics'));
      const status = el('div', 'hint pad', t('If something goes wrong, press this and paste the copied text to the developer. Emails, home paths and keys are masked. You can also type /진단 in the chat box.'));
      copy.addEventListener('click', () => {
        copy.disabled = true;
        status.textContent = t('Collecting diagnostics…');
        void run()
          .catch(() => null)
          .then((result) => {
            status.textContent = diagnosticsText(result);
            copy.disabled = false;
          });
      });
      page.appendChild(section(t('Help'), row(t('Copy the app state as one block'), copy), status));
    }
    root.replaceChildren(withSectionNav(page, root));
    restoreScroll();
  }

  painted = render();
  /**
   * 설정 탭을 다시 열 때: 화면은 그대로 두고(빈 화면·맨 위로 튐 없음) 값과 로그인 상태·답변 취향만 새로 읽는다.
   * 팀 목록은 바뀔 때마다 스스로 다시 그린다.
   */
  const reopen = (): void => {
    painted = render();
    void loginControl?.refresh();
    styleParts?.refresh();
  };
  /** 캐릭터 테마가 바뀌었을 때: 팀원 목록의 이름·그림만 새 컨셉으로 다시 칠한다(화면 전체를 다시 만들지 않는다) */
  const repaintTeam = (): void => team?.repaint();
  /** 칸으로 바로 간다(지금은 'team' = 팀 설정). 다시 그리기가 끝난 뒤 그 칸을 맨 위에 둔다 */
  const reveal = (key: string): void =>
    void painted.then(() => {
      if (key === 'team') teamPane?.scrollIntoView({ block: 'start' });
    });
  return { root, refresh: render, reopen, reveal, repaintTeam };
}

/** 올린 그림을 가운데 기준 128px 정사각형 png 로 줄인다(설정 파일이 커지지 않게) */
function squareImage(file: File): Promise<string> {
  return createImageBitmap(file).then((bmp) => {
    const side = Math.min(bmp.width, bmp.height);
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    cv.getContext('2d')?.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 128, 128);
    return cv.toDataURL('image/png');
  });
}
