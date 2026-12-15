import type { QuickBridge, QuickView } from '../shared/quick-panel.js';
import { el, isEnterKey } from './dom.js';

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

function paint(): void {
  const v = view;
  if (v === null) return;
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
  const fresh = view === null || view.mode !== v.mode || (v.notice !== null && v.notice !== view.notice);
  view = v;
  if (fresh) input.value = '';
  paint();
  if (input.isConnected) input.focus();
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    quick.hide();
    return;
  }
  if (!isEnterKey(e) || e.shiftKey) return;
  e.preventDefault();
  const text = input.value.trim();
  const v = view;
  if (text === '' || v === null) return;
  if (v.mode === 'home' && v.job !== null) quick.followUp(v.job.id, text);
  else if (v.mode !== 'home') quick.add(v.mode, text);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') quick.hide();
});
