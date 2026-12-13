import type { AccountCheck } from '../shared/account-state.js';
import { AI_PROVIDERS, providerOf, type AiProviderId } from '../shared/external-ai.js';
import type { AiStatusView, ExternalAiApi } from '../shared/external-ai-ipc.js';
import { AI_LOGO_SVG, aiLogoUrl } from './ai-logos.js';
import { el } from './dom.js';

export type ChatTarget = 'team' | AiProviderId;

export interface AiBarDeps {
  readonly auth: { check(): Promise<AccountCheck>; login(): Promise<unknown> };
  readonly externalAi: ExternalAiApi;
  /** Claude 팀이 쓸 계정(프로필) 목록과 지금 고른 것, 바꾸기. 없으면 계정 고르기를 그리지 않는다 */
  readonly accounts?: { list(): Promise<{ readonly names: readonly string[]; readonly selected: string | null }>; choose(name: string | null): Promise<unknown> };
}

/** 칩의 공식 로고 그림 */
const logo = (t: ChatTarget): HTMLElement => {
  const img = el('img', `ai-logo ${t}`);
  img.src = aiLogoUrl(AI_LOGO_SVG[t]);
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  return img;
};
const LABEL = (t: ChatTarget): string => (t === 'team' ? 'Claude team' : (providerOf(t)?.label ?? t));
const KEY = 'rauha.chat.ai';

/**
 * 채팅 맨 위: 누구에게 물을지(Claude 팀 · Kiro · ChatGPT) 칩과, 고른 AI 의 계정·로그인 단추.
 * 로그인은 각 회사 앱(CLI)이 하고 rauha 는 토큰을 읽지 않는다. 로그인 창이 열리면 돌아왔을 때 다시 확인한다.
 */
export function buildAiBar(deps: AiBarDeps, onPick: (t: ChatTarget) => void) {
  const root = el('div', 'ai-bar');
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-label', 'Who answers');
  let target: ChatTarget = 'team';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'team' || providerOf(saved) !== null) target = saved as ChatTarget;
  } catch {
    /* 기억 못 해도 기본(팀) */
  }
  let claude: AccountCheck | null = null;
  let others: readonly AiStatusView[] = [];
  let note = '';
  let busy = false;

  const state = (t: ChatTarget): { tone: 'ok' | 'warn' | 'off' | 'wait'; text: string; who: string; why?: string } => {
    if (t === 'team') {
      if (claude === null) return { tone: 'wait', text: 'Checking…', who: '' };
      return claude.state.kind === 'signed-in' ? { tone: 'ok', text: 'Signed in', who: claude.state.who } : claude.state.kind === 'signed-out' ? { tone: 'warn', text: 'Signed out', who: '' } : { tone: 'off', text: 'Unknown', who: '', why: claude.state.reason };
    }
    const s = others.find((x) => x.id === t);
    if (s === undefined) return { tone: 'wait', text: 'Checking…', who: '' };
    if (!s.installed) return { tone: 'off', text: 'Not installed', who: '' };
    return s.signedIn ? { tone: 'ok', text: 'Signed in', who: s.who } : { tone: 'warn', text: 'Signed out', who: '' };
  };

  let accounts: { readonly names: readonly string[]; readonly selected: string | null } | null = null;
  async function load(): Promise<void> {
    const [c, o, a] = await Promise.all([deps.auth.check().catch(() => null), deps.externalAi.status().catch(() => [] as readonly AiStatusView[]), deps.accounts?.list().catch(() => null) ?? Promise.resolve(null)]);
    claude = c;
    others = o;
    accounts = a;
    paint();
  }

  const run = async (work: () => Promise<{ ok: boolean; error?: string } | unknown>, done: string): Promise<void> => {
    if (busy) return;
    busy = true;
    note = '';
    paint();
    try {
      const r = (await work()) as { ok?: boolean; error?: string } | undefined;
      note = r !== undefined && r.ok === false ? (r.error ?? 'Something went wrong.') : done;
    } catch (e) {
      note = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
      await load();
    }
  };

  // 로고 그림은 한 번만 만들어 다시 그릴 때 옮겨 단다(새로 만들면 그림을 다시 읽는 동안 한 박자 비어 깜빡인다)
  const logos = new Map<ChatTarget, HTMLElement>();
  const logoOf = (t: ChatTarget): HTMLElement => {
    const made = logos.get(t) ?? logo(t);
    logos.set(t, made);
    return made;
  };
  // 보이는 것이 그대로면 다시 그리지 않는다(창에 초점이 올 때마다 다시 읽는데, 같으면 손대지 않아 깜빡임·선택 칸 초점 잃음이 없다)
  let paintedKey = '';

  function paint(): void {
    const key = JSON.stringify({ target, claude, others, note, busy, accounts });
    if (key === paintedKey) return;
    paintedKey = key;
    const chips = el('div', 'ai-chips');
    for (const t of ['team', ...AI_PROVIDERS.map((p) => p.id)] as ChatTarget[]) {
      const s = state(t);
      const b = el('button', `ai-chip${t === target ? ' on' : ''}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(t === target));
      b.title = `${LABEL(t)} · ${s.text}${s.who === '' ? '' : ` · ${s.who}`}${s.why === undefined ? '' : ` · ${s.why}`}`;
      b.append(logoOf(t), el('span', undefined, LABEL(t)), el('span', `ai-dot ${s.tone}`));
      b.addEventListener('click', () => {
        target = t;
        note = '';
        try {
          localStorage.setItem(KEY, t);
        } catch {
          /* 무시 */
        }
        onPick(t);
        paint();
      });
      chips.append(b);
    }
    // 고른 AI 의 계정과 로그인 단추
    const acct = el('div', 'ai-acct');
    const s = state(target);
    const pill = el('span', `ai-pill ${s.tone}`, s.text);
    // 알 수 없음은 왜 모르는지 마우스를 올리면 보인다(실행 파일을 못 찾음 등)
    if (s.why !== undefined) pill.title = s.why;
    acct.append(pill);
    if (s.who !== '') acct.append(el('span', 'hint ai-who', s.who));
    const btn = (text: string, primary: boolean, fn: () => void): void => {
      const b = el('button', `btn sm${primary ? ' primary' : ''}`, busy ? '…' : text);
      b.type = 'button';
      b.disabled = busy;
      b.addEventListener('click', fn);
      acct.append(b);
    };
    if (target === 'team') {
      // 어느 Claude 계정(프로필)으로 일할지: 바꾸면 다음 작업부터 바로 그 계정. 한도가 찬 계정에서 다른 계정으로 옮길 때 쓴다
      if (deps.accounts !== undefined && accounts !== null && accounts.names.length > 0) {
        const pick = el('select', 'sm ai-account');
        pick.title = 'Claude account the team uses. Changing it applies to the next task right away.';
        pick.setAttribute('aria-label', 'Claude account');
        const auto = el('option', undefined, 'Follow folder rules');
        auto.value = '';
        pick.append(auto, ...accounts.names.map((n) => {
          const o = el('option', undefined, n);
          o.value = n;
          return o;
        }));
        pick.value = accounts.selected ?? '';
        pick.disabled = busy;
        const choose = deps.accounts.choose;
        // 계정 고르기는 설정 한 줄만 바꾸므로 단추를 "…"로 잠그지 않는다(잠갔다 푸는 동안 막대가 깜빡인다). 로그인 상태는 뒤에서 조용히 다시 읽는다.
        pick.addEventListener('change', () => {
          const name = pick.value === '' ? null : pick.value;
          void choose(name)
            .then(() => (note = `The team now uses ${name === null ? 'the folder rules' : `the ${name} account`} from the next task.`))
            .catch((e: unknown) => (note = e instanceof Error ? e.message : String(e)))
            .then(load);
        });
        acct.prepend(pick);
      }
      if (s.tone === 'warn') btn('Sign in', true, () => void run(() => deps.auth.login(), `A browser opened to sign in to Claude${accounts?.selected ? ` (${accounts.selected} account)` : ''}.`));
    } else {
      const id = target;
      const p = providerOf(id);
      if (s.text === 'Not installed' && id === 'codex') btn('Install', true, () => void run(() => deps.externalAi.install(id), 'Installed the Codex CLI. Now sign in.'));
      else if (s.text === 'Not installed') acct.append(el('span', 'hint', p?.install ?? ''));
      else if (s.tone === 'warn') btn('Sign in', true, () => void run(() => deps.externalAi.login(id), 'A sign-in window opened. Finish there, then come back here.'));
      else if (s.tone === 'ok') {
        btn('Switch account', false, () => void run(() => deps.externalAi.login(id, true), 'Signed out of the current account. A sign-in window opened for the other one.'));
        btn('Sign out', false, () => void run(() => deps.externalAi.logout(id), `Signed out of ${p?.label ?? id}.`));
      }
    }
    if (note !== '') acct.append(el('span', 'hint ai-note', note));
    root.replaceChildren(chips, acct);
  }

  // 로그인 창(브라우저·터미널)에서 돌아오면 다시 확인한다
  window.addEventListener('focus', () => {
    if (root.isConnected) void load();
  });
  paint();
  void load();
  queueMicrotask(() => onPick(target));
  return { root, target: () => target };
}
