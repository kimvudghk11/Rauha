import type { ConnectorApi, ConnectorListView, ConnectorReply, ConnectorView } from '../shared/connector-api.js';
import type { PluginApi, PluginListView, PluginReply } from '../shared/plugin-api.js';
import { connectorStatusText } from './connectors-view.js';
import { el, isEnterKey } from './dom.js';
import { exampleRow } from './example-chips.js';

/** 분류(왼쪽 목록) */
type Section = 'connectors' | 'mcp' | 'plugins' | 'skills' | 'marketplaces';
const SECTIONS: readonly { readonly id: Section; readonly label: string; readonly hint: string; readonly icon: string }[] = [
  { id: 'connectors', label: 'Connectors', hint: 'Work apps teammates can read and write in chat', icon: 'M7 7h4v4H7z M13 13h4v4h-4z M11 9h2a2 2 0 0 1 2 2v2' },
  { id: 'mcp', label: 'MCP servers', hint: 'Any remote MCP address (https, sign-in in your browser)', icon: 'M4 6h16v5H4z M4 13h16v5H4z M7 8.5h.01 M7 15.5h.01' },
  { id: 'plugins', label: 'Plugins', hint: 'Claude Code plugins: commands, agents, skills, hooks', icon: 'M9 4h6v3a2 2 0 1 0 0 4v0h3v6h-3a2 2 0 1 0-4 0H6v-6h3a2 2 0 1 0 0-4z' },
  { id: 'skills', label: 'Skills', hint: 'Your own skill folders', icon: 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z' },
  { id: 'marketplaces', label: 'Marketplaces', hint: 'Where plugins come from', icon: 'M4 9l2-5h12l2 5 M4 9h16v10H4z M9 19v-5h6v5' },
];

/** 이름으로 아는 서비스의 색(아이콘 바탕) */
const BRAND: Readonly<Record<string, string>> = {
  notion: '#111111', confluence: '#1868DB', jira: '#0052CC', atlassian: '#0052CC', slack: '#4A154B', github: '#24292F', gitlab: '#E24329', linear: '#5E6AD2', figma: '#F24E1E', sentry: '#362D59', datadog: '#632CA6', google: '#4285F4', gmail: '#EA4335', drive: '#1FA463', asana: '#F06A6A', stripe: '#635BFF', vercel: '#000000', supabase: '#3ECF8E', postgres: '#336791', aws: '#FF9900', playwright: '#2EAD33', context7: '#0EA5E9',
};
/** 이름·설명 낱말로 분류(카드의 칩) */
// 앞에서부터 맞는 첫 분류. 개발 흐름 낱말을 디자인·문서보다 먼저 본다("test-driven", "design the architecture" 같은 말에 속지 않게)
const KINDS: readonly (readonly [RegExp, string])[] = [
  [/notion|confluence|\bwiki\b|google docs|google drive/i, 'Docs & wiki'],
  [/jira|linear|asana|\bissues?\b|ticket/i, 'Issues & tasks'],
  [/slack|gmail|\bmail\b|message/i, 'Messages'],
  [/figma|frontend|\bui\b|\bux\b|design system|screens?\b/i, 'Design'],
  [/github|gitlab|\bgit\b|\bcode\b|review|lint|refactor|debug|develop|feature|typescript|python|java/i, 'Development'],
  [/\btests?\b|playwright|\bqa\b|e2e/i, 'Testing'],
  [/skill/i, 'Skills'],
  [/sentry|datadog|monitor|log|incident/i, 'Monitoring'],
  [/postgres|sql|database|supabase|data\b|analytics/i, 'Data'],
  [/aws|vercel|deploy|docker|cloud|infra/i, 'Cloud & deploy'],
  [/doc|readme|writing|blog/i, 'Writing'],
];
const kindOf = (text: string): string => KINDS.find(([re]) => re.test(text))?.[1] ?? 'Tools';
const brandOf = (text: string): string => {
  const key = Object.keys(BRAND).find((k) => text.toLowerCase().includes(k));
  if (key !== undefined) return BRAND[key] as string;
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 45% 42%)`;
};

function svgIcon(path: string): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

/** 카드 머리의 둥근 네모 아이콘(서비스 색 + 첫 글자) */
function avatar(name: string): HTMLElement {
  const a = el('span', 'ext-avatar', (name.replace(/^[^A-Za-z0-9가-힣]+/, '')[0] ?? '?').toUpperCase());
  a.style.background = brandOf(name);
  a.setAttribute('aria-hidden', 'true');
  return a;
}

export interface ExtensionsDeps {
  readonly connectors: ConnectorApi;
  readonly plugins: PluginApi;
  /** 예시 요청을 채팅 입력칸에 채운다 */
  readonly toChat?: (text: string) => void;
}

/**
 * 확장 탭(Claude 앱의 연결 화면처럼): 왼쪽 분류 · 오른쪽 카드. 카드마다 아이콘·분류 칩·상태·버튼.
 * 버튼을 누르면 그 카드에서 바로 진행(돌아가는 표시)과 결과(✓ 또는 이유)를 보인다.
 */
export function buildExtensions(deps: ExtensionsDeps) {
  const root = el('section', 'ext');
  let section: Section = 'connectors';
  let connectors: ConnectorListView | null = null;
  let plugins: PluginListView | null = null;
  /** 카드별 진행 중·결과: key → 상태 */
  const busy = new Map<string, string>();
  const done = new Map<string, { ok: boolean; text: string }>();

  const head = el('div', 'rhead');
  head.append(el('b', undefined, 'Extensions'), el('span', 'hint grow', 'Connect work apps and add Claude Code plugins. Teammates use what you turn on from the next request.'));
  const toast = el('div', 'ext-toast');
  toast.hidden = true;
  const nav = el('nav', 'ext-nav');
  nav.setAttribute('aria-label', 'Extension kinds');
  const main = el('div', 'ext-main');
  const body = el('div', 'ext-body');
  body.append(nav, main);
  root.append(head, toast, body);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const say = (text: string, ok = true): void => {
    toast.textContent = text;
    toast.className = `ext-toast ${ok ? 'ok' : 'bad'}`;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 6000);
  };

  /** 카드의 버튼 한 개 일: 누른 카드만 돌아가고, 끝나면 그 카드에 결과를 남긴다 */
  const act = <R extends { ok: boolean }>(key: string, label: string, success: string, work: () => Promise<R>, after: (r: R) => void): void => {
    if (busy.has(key)) return;
    busy.set(key, label);
    done.delete(key);
    paint();
    void work()
      .then((r) => {
        after(r);
        const err = r.ok ? null : ((r as unknown as { error?: string }).error ?? 'Something went wrong.');
        done.set(key, { ok: r.ok, text: r.ok ? success : err! });
        say(r.ok ? success : err!, r.ok);
      })
      .catch((e: unknown) => {
        const text = e instanceof Error ? e.message : String(e);
        done.set(key, { ok: false, text });
        say(text, false);
      })
      .finally(() => {
        busy.delete(key);
        paint();
      });
  };

  const btn = (text: string, cls: string, key: string | null, onClick: () => void): HTMLButtonElement => {
    const b = el('button', cls);
    b.type = 'button';
    const working = key !== null ? busy.get(key) : undefined;
    if (working !== undefined) {
      b.disabled = true;
      b.append(el('span', 'spinner'), ` ${working}…`);
    } else b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };

  function card(o: { key: string; name: string; sub?: string; kind: string; desc: string; status?: { text: string; tone: 'ok' | 'warn' | 'bad' | 'off' }; actions: HTMLElement[]; extra?: HTMLElement[] }): HTMLElement {
    const c = el('div', `ext-card${busy.has(o.key) ? ' busy' : ''}`);
    const top = el('div', 'ext-card-top');
    // 이름 한 줄, 그 아래 분류 칩 + 주소·범위 한 줄(세 줄로 쌓으면 카드 머리가 카드의 절반을 먹었고, 칩을 이름 옆에 두면 긴 이름이 잘렸다)
    const title = el('div', 'ext-card-title');
    const name = el('b', 'ext-name', o.name);
    name.title = o.name;
    const meta = el('div', 'ext-meta');
    meta.append(el('span', 'ext-kind', o.kind));
    if (o.sub !== undefined) {
      const sub = el('span', 'dim ext-sub', o.sub);
      sub.title = o.sub;
      meta.append(sub);
    }
    title.append(name, meta);
    top.append(avatar(o.name), title);
    if (o.status !== undefined) top.append(el('span', `ext-pill ${o.status.tone}`, o.status.text));
    // 설명은 세 줄까지만 보이고 전체는 마우스를 올리면 보인다(긴 설명 카드 하나가 줄 전체 높이를 늘렸다)
    const desc = el('div', 'ext-desc', o.desc);
    desc.title = o.desc;
    c.append(top, desc);
    const r = done.get(o.key);
    if (r !== undefined) c.append(el('div', `ext-result ${r.ok ? 'ok' : 'bad'}`, `${r.ok ? '✓' : '✕'} ${r.text}`));
    if (o.extra !== undefined) c.append(...o.extra);
    const bar = el('div', 'ext-actions');
    bar.append(...o.actions);
    // 카드 안 단추는 공통 작은 단추(.btn.sm)로: 카드 하나에 큰 단추가 여럿이면 카드가 무거워 보였다
    c.append(bar);
    for (const b of c.querySelectorAll('.btn')) b.classList.add('sm');
    return c;
  }

  const takeConnectors = (r: ConnectorReply): void => void (connectors = r.view);
  const takePlugins = (r: PluginReply): void => void (plugins = r.view);

  function connectorStatus(c: ConnectorView): { text: string; tone: 'ok' | 'warn' | 'bad' | 'off' } {
    return { text: connectorStatusText({ status: c.status, note: null }), tone: c.status === 'connected' ? 'ok' : c.status === 'failed' ? 'bad' : c.status === 'needs-auth' || c.status === 'signing-in' ? 'warn' : 'off' };
  }

  function connectorActions(c: ConnectorView): HTMLElement[] {
    const out: HTMLElement[] = [];
    if (c.status === 'signing-in') out.push(btn('Cancel sign-in', 'btn', null, () => void deps.connectors.cancel(c.id)));
    else if (c.status !== 'connected' && c.status !== 'checking') out.push(btn(c.status === 'needs-auth' ? 'Sign in' : 'Connect', 'btn primary', `c:${c.id}`, () => act(`c:${c.id}`, 'Opening sign-in', `${c.label}: finish signing in in your browser.`, () => deps.connectors.connect(c.id), takeConnectors)));
    out.push(btn('Disconnect', 'btn', `x:${c.id}`, () => act(`x:${c.id}`, 'Disconnecting', `Disconnected ${c.label}.`, () => deps.connectors.remove(c.id), takeConnectors)));
    return out;
  }

  function paintConnectors(): HTMLElement[] {
    if (connectors === null) return [el('div', 'ext-loading', 'Reading connectors…')];
    const v = connectors;
    const added = new Map(v.connectors.map((c) => [c.id, c]));
    const cards = v.presets.map((p) => {
      const mine = added.get(p.id);
      const key = `p:${p.id}`;
      if (p.unavailable !== null) return card({ key, name: p.label, kind: kindOf(`${p.label} ${p.covers}`), sub: p.covers, desc: `${p.summary} ${p.unavailable}`, status: { text: 'Coming soon', tone: 'off' }, actions: [], extra: [exampleRow(p.examples, deps.toChat)] });
      if (mine !== undefined) return card({ key, name: p.label, kind: kindOf(`${p.label} ${p.covers}`), sub: p.covers, desc: p.summary, status: connectorStatus(mine), actions: connectorActions(mine), extra: [exampleRow(p.examples, deps.toChat)] });
      return card({ key, name: p.label, kind: kindOf(`${p.label} ${p.covers}`), sub: p.covers, desc: p.summary, status: { text: 'Not connected', tone: 'off' }, actions: [btn('Connect', 'btn primary', key, () => act(key, 'Connecting', `Added ${p.label}. Finish signing in in your browser.`, () => deps.connectors.addPreset(p.id), takeConnectors))], extra: [exampleRow(p.examples, deps.toChat)] });
    });
    const grid = el('div', 'ext-grid');
    grid.append(...cards);
    return [grid];
  }

  function paintMcp(): HTMLElement[] {
    if (connectors === null) return [el('div', 'ext-loading', 'Reading MCP servers…')];
    const presetIds = new Set(connectors.presets.map((p) => p.id));
    const custom = connectors.connectors.filter((c) => !presetIds.has(c.id));
    const grid = el('div', 'ext-grid');
    grid.append(...custom.map((c) => card({ key: `m:${c.id}`, name: c.label, kind: kindOf(`${c.label} ${c.url}`), sub: c.url, desc: c.note ?? 'Remote MCP server. Teammates can call its tools in chat; every write asks you first.', status: connectorStatus(c), actions: connectorActions(c) })));
    const form = el('div', 'ext-form');
    const name = el('input');
    name.placeholder = 'Name (e.g. Linear)';
    const url = el('input');
    url.placeholder = 'https://mcp.example.com/mcp';
    const add = (): void => act('add-mcp', 'Adding', `Added ${name.value || 'server'}. Finish signing in in your browser.`, () => deps.connectors.addCustom({ label: name.value, url: url.value }), (r) => {
      takeConnectors(r);
      if (r.ok) name.value = url.value = '';
    });
    url.addEventListener('keydown', (e) => {
      if (isEnterKey(e)) add();
    });
    name.className = 'ext-name-input';
    url.className = 'grow';
    const row = el('div', 'ext-form-row');
    row.append(name, url, btn('Add server', 'btn primary', 'add-mcp', add));
    form.append(el('b', undefined, 'Add an MCP server'), el('span', 'hint', 'Remote MCP over https with OAuth sign-in. Tokens stay with Claude Code in this account’s folder; rauha never sees them.'), row);
    // 빈 목록이면 안내 줄 대신 추가 칸만 둔다(안내 문구가 혼자 들여쓰여 떠 있었다)
    return custom.length === 0 ? [form] : [grid, form];
  }

  function paintPlugins(): HTMLElement[] {
    if (plugins === null) return [el('div', 'ext-loading', 'Reading plugins from Claude Code…')];
    const v = plugins;
    const out: HTMLElement[] = [];
    if (v.problem !== null) out.push(el('div', 'ext-problem', v.problem));
    // 추천
    out.push(el('div', 'ext-h', 'Recommended'));
    const rec = el('div', 'ext-grid');
    rec.append(
      ...v.picks.map((p) => {
        const key = `pi:${p.id}`;
        const inst = v.installed.find((i) => i.id === p.id);
        return card({
          key,
          name: p.label,
          kind: kindOf(`${p.label} ${p.summary}`),
          sub: p.id,
          desc: p.note !== null ? `${p.summary} ${p.note}` : p.summary,
          status: p.installed ? { text: inst?.enabled === false ? 'Installed · off' : 'Installed', tone: inst?.enabled === false ? 'off' : 'ok' } : { text: 'Not installed', tone: 'off' },
          actions: p.installed ? [] : [btn('Install', 'btn primary', key, () => act(key, 'Installing', `Installed ${p.label}. Teammates load it from the next request.`, () => deps.plugins.install({ id: p.id, marketplace: p.marketplace }), takePlugins))],
          extra: [exampleRow(p.examples, deps.toChat)],
        });
      }),
    );
    out.push(rec);
    // 설치된 것
    out.push(el('div', 'ext-h', `Installed (${v.installed.length})`));
    const inst = el('div', 'ext-grid');
    if (v.installed.length === 0) inst.append(el('div', 'ext-empty', 'No plugins installed yet. Install one above or find one below.'));
    inst.append(
      ...v.installed.map((p) => {
        const key = `pl:${p.id}`;
        const [name, market] = p.id.split('@');
        return card({
          key,
          name: name ?? p.id,
          kind: kindOf(`${p.id} ${p.description ?? ''}`),
          sub: `${market ?? ''}${p.version !== null ? ` · v${p.version}` : ''}`,
          desc: p.description ?? 'Installed from your marketplaces.',
          status: p.enabled ? { text: 'On', tone: 'ok' } : { text: 'Off', tone: 'off' },
          actions: [
            btn(p.enabled ? 'Turn off' : 'Turn on', 'btn', key, () => act(key, p.enabled ? 'Turning off' : 'Turning on', `${name} is ${p.enabled ? 'off' : 'on'}.`, () => (p.enabled ? deps.plugins.disable(p.id) : deps.plugins.enable(p.id)), takePlugins)),
            btn('Uninstall', 'btn', `u:${p.id}`, () => act(`u:${p.id}`, 'Uninstalling', `Uninstalled ${name}.`, () => deps.plugins.uninstall(p.id), takePlugins)),
          ],
        });
      }),
    );
    out.push(inst);
    // 찾기
    out.push(el('div', 'ext-h', `Browse (${v.available.length})`));
    const search = el('input', 'ext-search');
    search.placeholder = 'Search plugins by name or what they do';
    search.value = browseQuery;
    const grid = el('div', 'ext-grid');
    const paintBrowse = (): void => {
      const q = search.value.trim().toLowerCase();
      browseQuery = search.value;
      const list = v.available.filter((a) => q === '' || a.id.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)).slice(0, 60);
      grid.replaceChildren(
        ...(list.length === 0
          ? [el('div', 'ext-empty', 'No plugins match.')]
          : list.map((a) => {
              const key = `pa:${a.id}`;
              return card({ key, name: a.name, kind: kindOf(`${a.name} ${a.description}`), sub: a.marketplace, desc: a.description || 'No description.', actions: [btn('Install', 'btn primary', key, () => act(key, 'Installing', `Installed ${a.name}. Teammates load it from the next request.`, () => deps.plugins.install({ id: a.id }), takePlugins))] });
            })),
      );
    };
    search.addEventListener('input', paintBrowse);
    paintBrowse();
    out.push(search, grid);
    return out;
  }
  let browseQuery = '';

  function paintSkills(): HTMLElement[] {
    if (plugins === null) return [el('div', 'ext-loading', 'Reading skills…')];
    const grid = el('div', 'ext-grid');
    if (plugins.skills.length === 0) grid.append(el('div', 'ext-empty', 'No skills of your own yet. Skills come with plugins, or from folders in this account’s Claude Code skills folder.'));
    grid.append(...plugins.skills.map((s) => card({ key: `s:${s.name}`, name: s.name, kind: kindOf(`${s.name} ${s.description}`), desc: s.description || 'No description.', status: { text: 'Ready', tone: 'ok' }, actions: [btn('Move to trash', 'btn', `s:${s.name}`, () => act(`s:${s.name}`, 'Removing', `Moved ${s.name} to the trash.`, () => deps.plugins.removeSkill(s.name), takePlugins))] })));
    return [grid];
  }

  function paintMarketplaces(): HTMLElement[] {
    if (plugins === null) return [el('div', 'ext-loading', 'Reading marketplaces…')];
    const grid = el('div', 'ext-grid');
    grid.append(card({ key: 'mk:official', name: 'Anthropic plugin directory', kind: 'Built in', desc: 'Anthropic’s official directory. Always available.', status: { text: 'Built in', tone: 'ok' }, actions: [] }));
    grid.append(...plugins.marketplaces.map((m) => card({ key: `mk:${m.name}`, name: m.name, kind: 'Marketplace', sub: m.source, desc: `Plugins from ${m.source || m.name}.`, actions: [btn('Remove', 'btn', `mk:${m.name}`, () => act(`mk:${m.name}`, 'Removing', `Removed ${m.name}.`, () => deps.plugins.removeMarketplace(m.name), takePlugins))] })));
    const form = el('div', 'ext-form');
    const src = el('input');
    src.placeholder = 'owner/repo or https://… marketplace';
    const add = (): void => act('add-mk', 'Adding', 'Added the marketplace. Its plugins show under Plugins → Browse.', () => deps.plugins.addMarketplace(src.value), (r) => {
      takePlugins(r);
      if (r.ok) src.value = '';
    });
    src.addEventListener('keydown', (e) => {
      if (isEnterKey(e)) add();
    });
    src.className = 'grow';
    const row = el('div', 'ext-form-row');
    row.append(src, btn('Add', 'btn primary', 'add-mk', add));
    form.append(el('b', undefined, 'Add a marketplace'), row);
    return [grid, form];
  }

  function counts(id: Section): string {
    if (id === 'connectors') return connectors === null ? '' : String(connectors.connectors.filter((c) => connectors!.presets.some((p) => p.id === c.id)).length);
    if (id === 'mcp') return connectors === null ? '' : String(connectors.connectors.filter((c) => !connectors!.presets.some((p) => p.id === c.id)).length);
    if (id === 'plugins') return plugins === null ? '' : String(plugins.installed.length);
    if (id === 'skills') return plugins === null ? '' : String(plugins.skills.length);
    return plugins === null ? '' : String(plugins.marketplaces.length + 1);
  }

  function paint(): void {
    nav.replaceChildren(
      ...SECTIONS.map((s) => {
        const b = el('button', `ext-nav-item${s.id === section ? ' on' : ''}`);
        b.type = 'button';
        b.title = s.hint;
        const ic = el('span', 'ext-nav-icon');
        ic.append(svgIcon(s.icon));
        b.append(ic, el('span', 'grow', s.label), el('span', 'dim', counts(s.id)));
        b.addEventListener('click', () => ((section = s.id), paint()));
        return b;
      }),
    );
    const meta = SECTIONS.find((s) => s.id === section)!;
    const title = el('div', 'ext-title');
    title.append(el('b', undefined, meta.label), el('span', 'hint', meta.hint));
    const refresh = btn('Check again', 'btn sm', 'refresh', () =>
      act('refresh', 'Checking', 'Up to date.', async () => {
        [connectors, plugins] = await Promise.all([deps.connectors.refresh(), deps.plugins.refresh()]);
        return { ok: true };
      }, () => undefined),
    );
    title.append(refresh);
    const content = section === 'connectors' ? paintConnectors() : section === 'mcp' ? paintMcp() : section === 'plugins' ? paintPlugins() : section === 'skills' ? paintSkills() : paintMarketplaces();
    main.replaceChildren(title, ...content);
  }

  paint();
  const stop = deps.connectors.onChange((next) => {
    if (!root.isConnected && connectors !== null) return stop();
    connectors = next;
    paint();
  });
  void deps.connectors.list().then((v) => ((connectors = v), paint()), (e: unknown) => say(e instanceof Error ? e.message : String(e), false));
  void deps.plugins.list().then((v) => ((plugins = v), paint()), (e: unknown) => say(e instanceof Error ? e.message : String(e), false));
  return { root };
}
