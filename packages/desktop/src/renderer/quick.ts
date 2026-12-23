import type { QuickBridge, QuickView } from '../shared/quick-panel.js';
import { answerMarkdown } from '../shared/answer-markdown.js';
import { parseMarkdown } from '../shared/markdown.js';
import { limitTone } from '../shared/settings.js';
import { el, isEnterKey } from './dom.js';
import { glyph, type Glyph } from './quick-icons.js';
import { characterSetById } from './character-sets/index.js';
import { CHARACTER_ROLES, setSprite, type CharacterRole } from './characters.js';
import { renderMarkdown } from './markdown-view.js';
import { paintSpriteFace } from './pixel-art.js';

/** 델피 빠른 창 화면. 글은 전부 textContent 로만 넣는다. */
const quick = (window as unknown as { quick: QuickBridge }).quick;
const root = document.getElementById('quick') as HTMLElement;

const input = el('textarea', 'quick-input');
input.rows = 1;
let view: QuickView | null = null;

const btn = (label: string, cls: string, go: () => void): HTMLButtonElement => {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', go);
  return b;
};

const PLACEHOLDER = { todo: 'New todo…  (Enter to add, Esc to close)', memo: 'Memo…  (Enter to save, Shift+Enter for a new line)' } as const;

/** 우클릭 대화창: 할 일·메모 칩을 누르면 같은 입력칸이 그 일로 바뀐다 */
let draft: 'chat' | 'todo' | 'memo' = 'chat';
let popOpen = false;

const DRAFT_HINT = { todo: '할 일 한 줄…  (Esc 로 대화로)', memo: '메모…  (Shift+Enter 줄바꿈)' } as const;

/** 한도 막대 한 줄(%만 보인다). 모양은 chat.css 의 .limit 을 쓴다 */
function limitRow(label: string, w: { readonly percent: number } | null): HTMLElement {
  const row = el('div', 'limit');
  const bar = el('span', 'bar');
  row.append(el('span', 'lbl', label), bar);
  if (w === null) {
    row.append(el('span', 'dim', 'Not read yet'));
    return row;
  }
  const pct = Math.max(0, Math.min(100, Math.round(w.percent)));
  const fill = el('i');
  fill.style.width = `${pct}%`;
  fill.className = limitTone(pct);
  bar.append(fill);
  row.append(el('span', 'pct', `${pct}%`));
  return row;
}

function approvalCard(a: QuickView['approvals'][number]): HTMLElement {
  const card = el('div', 'qc-ask');
  const top = el('div', 'qc-ask-top');
  top.append(el('span', undefined, '허락이 필요해요'), el('span', 'qc-who', a.who));
  const btns = el('div', 'btns');
  if (a.simple) btns.append(btn('Deny', 'btn sm', () => quick.answer(a.id, 'deny')), btn('Allow once', 'btn sm primary', () => quick.answer(a.id, 'once')));
  else btns.append(btn('rauha 에서 답하기', 'btn sm primary', () => quick.openMain(null)));
  card.append(top, el('div', 'qc-cmd', a.headline), btns);
  return card;
}

const spriteOf = (v: QuickView) => {
  const role = (CHARACTER_ROLES as readonly string[]).includes(v.avatar.role) ? (v.avatar.role as CharacterRole) : 'intake';
  return setSprite(characterSetById(v.avatar.set), role);
};

/** 동그라미 프로필: 올린 그림이면 img, 아니면 캐릭터 얼굴을 캔버스에 그린다 */
function avatar(v: QuickView, cls: string): HTMLElement {
  const box = el('div', cls);
  if (v.avatar.image !== null) {
    const img = el('img');
    img.src = v.avatar.image;
    img.alt = '';
    box.append(img);
  } else {
    const cv = el('canvas');
    paintSpriteFace(cv, spriteOf(v), 4);
    box.append(cv);
  }
  return box;
}

/** 고정했거나 작은 창으로 접어 둔 대화창은 Esc 로 안 닫힌다 */
const holdsOpen = (): boolean => view?.mode === 'chat' && (view.pinned === true || view.collapsed === true);

function pinButton(on: boolean): HTMLButtonElement {
  const b = btn('', on ? 'qc-icon qc-pin on' : 'qc-icon qc-pin', () => quick.pin(!on));
  b.append(glyph('pin'));
  b.title = on ? '고정 풀기 (다른 곳을 눌러도 닫힘)' : '창 고정 (다른 곳을 눌러도 안 닫힘)';
  b.setAttribute('aria-pressed', String(on));
  return b;
}

function paintChat(v: QuickView): void {
  const c = v.chat;
  const head = el('div', 'qc-hd');
  const who = el('div', 'qc-name');
  const state = el('span', c.live > 0 ? 'qc-state on' : 'qc-state', c.live > 0 ? `일하는 중 ${c.live}` : '쉬는 중');
  const name = spriteOf(v).name;
  who.append(el('b', undefined, name), state);
  const pick = btn(c.title, 'qc-session', () => {
    popOpen = !popOpen;
    paint();
  });
  pick.append(glyph('chevronDown'));
  pick.title = '세션 고르기';
  const icon = (name: Glyph, title: string, go: () => void): HTMLButtonElement => {
    const b = btn('', 'qc-icon', go);
    b.append(glyph(name));
    b.title = title;
    return b;
  };
  const compact = v.collapsed === true;
  const fold = icon(compact ? 'restore' : 'minimize', compact ? '펼치기' : '작은 창으로 접기', () => {
    draft = 'chat';
    popOpen = false;
    quick.collapse(!compact);
  });
  if (compact) head.append(avatar(v, 'qc-avatar'), who, el('span', 'qc-gap'), fold, icon('expand', 'rauha 큰 창', () => quick.openMain(c.replyTo)), icon('close', '닫기', () => quick.hide()));
  else head.append(avatar(v, 'qc-avatar'), who, el('span', 'qc-gap'), pick, fold, icon('expand', 'rauha 큰 창', () => quick.openMain(c.replyTo)), pinButton(v.pinned === true), icon('more', '메뉴', () => quick.menu()), icon('close', '닫기 (Esc)', () => quick.hide()));
  const parts: HTMLElement[] = [head];
  if (popOpen && !compact) {
    const pop = el('div', 'qc-pop');
    const choose = (id: string | null) => () => {
      popOpen = false;
      quick.session(id);
      paint();
    };
    pop.append(btn('Main', c.session === null ? 'qc-opt on' : 'qc-opt', choose(null)));
    for (const s of c.sessions) {
      const o = btn('', c.session === s.id ? 'qc-opt on' : 'qc-opt', choose(s.id));
      o.append(el('span', s.live ? 'qc-dot on' : 'qc-dot'), el('span', 'qc-opt-t', s.title));
      pop.append(o);
    }
    parts.push(pop);
  }
  for (const a of v.approvals) parts.push(approvalCard(a));
  const msgs = el('div', 'qc-msgs');
  if (c.messages.length === 0) msgs.append(el('div', 'qc-empty', `${name}에게 무엇이든 말해 보세요. 일은 팀에 맡기고, 여기서 계속 이어 갈 수 있어요.`));
  for (const m of compact ? c.messages.slice(-1) : c.messages) {
    const bub = el('div', 'qc-bub', m.reply);
    if (m.live) {
      bub.textContent = '';
      const line = el('div', 'qc-task');
      line.append(el('span', 'qc-spin'), el('span', undefined, m.reply));
      bub.append(line);
    } else if (m.stopped) bub.classList.add('stopped');
    else {
      const md = renderMarkdown(parseMarkdown(answerMarkdown(m.reply)), { path: '', loadImage: () => Promise.reject(new Error('No images in answers')) });
      md.classList.add('md-chat');
      bub.textContent = '';
      bub.classList.add('md-on');
      bub.append(md);
    }
    const ai = el('div', 'qc-ai');
    ai.append(avatar(v, 'qc-avatar sm'), bub);
    if (!compact) msgs.append(el('div', 'qc-me', m.me));
    msgs.append(ai);
  }
  parts.push(msgs);
  if (v.notice !== null) parts.push(el('div', 'quick-notice qc-notice', v.notice));
  const chips = el('div', 'qc-chips');
  const chip = (name: Glyph, label: string, on: boolean, go: () => void) => {
    const b = btn(label, on ? 'qc-chip on' : 'qc-chip', go);
    b.prepend(glyph(name));
    return b;
  };
  const toggle = (kind: 'todo' | 'memo') => () => {
    draft = draft === kind ? 'chat' : kind;
    paint();
    input.focus();
  };
  chips.append(chip('plus', '할 일', draft === 'todo', toggle('todo')), chip('pencil', '메모', draft === 'memo', toggle('memo')), chip('external', '탭 · Docker', false, () => quick.menu()));
  const box = el('div', 'qc-cmp');
  input.placeholder = draft === 'chat' ? `${name}에게 말하기…` : DRAFT_HINT[draft];
  input.rows = compact ? 1 : draft === 'memo' ? 3 : 2;
  const row = el('div', 'qc-row');
  const target = draft === 'chat' ? (c.session === null ? 'Main' : '이 세션') : draft === 'todo' ? '할 일' : '메모';
  const targetLabel = el('span', 'qc-target', target);
  targetLabel.prepend(glyph('arrowRight'));
  const sendButton = btn('', 'qc-send', send);
  sendButton.append(glyph('send'));
  row.append(targetLabel, el('span', 'qc-gap'), el('span', 'qc-hint', 'Enter 보내기'), sendButton);
  box.append(input, row);
  if (!compact) parts.push(chips);
  parts.push(box);
  root.classList.add('chat');
  root.classList.toggle('compact', compact);
  root.classList.toggle('sized', v.sized === true && !compact);
  if (!compact) parts.push(resizeGrip(v.side === 'above' ? 'top' : 'bottom'));
  root.replaceChildren(...parts);
  msgs.scrollTop = msgs.scrollHeight;
  if (v.sized !== true || compact) requestAnimationFrame(() => quick.fit(root.offsetHeight + 24));
}

/** 대화창 모서리 손잡이: 끌면 크기를 바꾸고, 두 번 누르면 자동 크기로 돌아간다. 델피 반대쪽 모서리에 둔다 */
function resizeGrip(edge: 'top' | 'bottom'): HTMLElement {
  const grip = el('div', `qc-grip ${edge}`);
  grip.title = '끌어서 크기 조절 · 두 번 누르면 자동 크기';
  let from: { x: number; y: number; w: number; h: number } | null = null;
  grip.addEventListener('pointerdown', (e) => {
    from = { x: e.screenX, y: e.screenY, w: window.innerWidth, h: window.innerHeight };
    grip.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  grip.addEventListener('pointermove', (e) => {
    if (from === null) return;
    quick.resize(from.w + (e.screenX - from.x), from.h + (edge === 'top' ? from.y - e.screenY : e.screenY - from.y));
  });
  const stop = (): void => {
    from = null;
  };
  grip.addEventListener('pointerup', stop);
  grip.addEventListener('pointercancel', stop);
  grip.addEventListener('dblclick', () => quick.resize(0, 0));
  return grip;
}

function send(): void {
  const text = input.value.trim();
  const v = view;
  if (text === '' || v === null) return;
  if (v.mode === 'chat') {
    if (draft === 'chat') quick.say(text);
    else quick.add(draft, text);
    input.value = '';
    draft = 'chat';
    paint();
  } else if (v.mode === 'home' && v.job !== null) quick.followUp(v.job.id, text);
  else if (v.mode !== 'home') quick.add(v.mode, text);
}

function paint(): void {
  const v = view;
  if (v === null) return;
  if (v.mode === 'chat') return paintChat(v);
  root.classList.remove('chat', 'compact');
  const parts: HTMLElement[] = [];
  if (v.mode === 'home') {
    if (v.approvals.length > 0) {
      parts.push(el('h4', undefined, `Waiting for your OK (${v.approvals.length})`));
      for (const a of v.approvals) {
        const item = el('div', 'quick-item');
        const btns = el('div', 'btns');
        if (a.simple) btns.append(btn('Deny', 'btn sm', () => quick.answer(a.id, 'deny')), btn('Allow once', 'btn sm primary', () => quick.answer(a.id, 'once')));
        else btns.append(btn('Open in rauha', 'btn sm primary', () => quick.openMain(null)));
        item.append(el('span', 'who', a.who), el('div', undefined, a.headline), btns);
        parts.push(item);
      }
    }
    if (v.job !== null) {
      const job = v.job;
      const item = el('div', 'quick-item');
      item.append(el('div', undefined, job.request), el('div', 'quick-line', job.line));
      parts.push(el('h4', undefined, job.live ? 'Working on' : 'Last task'), item);
      input.placeholder = job.live ? 'Add to this task…  (Enter to send)' : 'Ask a follow-up…  (Enter to send)';
      parts.push(input);
    } else if (v.approvals.length === 0) parts.push(el('div', 'quick-line', 'Nothing running right now.'));
    if (v.usage !== null) parts.push(el('h4', undefined, 'Usage'), limitRow('Session (5h)', v.usage.session), limitRow('This week', v.usage.weekly));
  } else {
    parts.push(el('h4', undefined, v.mode === 'todo' ? 'Add a todo' : 'Leave a memo'));
    input.placeholder = PLACEHOLDER[v.mode];
    input.rows = v.mode === 'memo' ? 3 : 1;
    parts.push(input);
  }
  if (v.notice !== null) parts.push(el('div', 'quick-notice', v.notice));
  const foot = el('div', 'quick-foot');
  foot.append(btn('Open rauha', 'quick-link', () => quick.openMain(v.job?.id ?? null)), btn('Close', 'quick-link', () => quick.hide()));
  parts.push(foot);
  root.replaceChildren(...parts);
  requestAnimationFrame(() => quick.fit(root.scrollHeight + 2));
}

quick.onView((v) => {
  const fresh = view === null || view.mode !== v.mode || (v.mode !== 'chat' && v.notice !== null && v.notice !== view.notice);
  if (view === null || view.mode !== v.mode) {
    draft = 'chat';
    popOpen = false;
  }
  view = v;
  if (fresh) input.value = '';
  paint();
  if (input.isConnected) input.focus();
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    if (view?.mode === 'chat' && draft !== 'chat') {
      draft = 'chat';
      paint();
    } else if (!holdsOpen()) quick.hide();
    return;
  }
  if (!isEnterKey(e) || e.shiftKey) return;
  e.preventDefault();
  send();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target !== input && !holdsOpen()) quick.hide();
});
