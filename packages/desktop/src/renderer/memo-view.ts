import type { MemoApi } from '../shared/data-api.js';
import type { Memo, MemoResult } from '../shared/memo.js';
import { el, isEnterKey } from './dom.js';
import { button } from './todo-parts.js';

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
};

/** 할 일 탭의 메모: 위에서 쓰고, 아래 목록에서 고치고 지운다. 바탕화면 델피 우클릭 "메모 남기기"도 여기로 들어온다. */
export function buildMemo(api: MemoApi) {
  const root = el('div', 'memo');
  const input = el('textarea', 'memo-input');
  input.placeholder = 'Write a memo…  (Ctrl/⌘+Enter to add)';
  input.rows = 3;
  const notice = el('div', 'notice');
  notice.hidden = true;
  const list = el('div', 'memo-list');
  let memos: readonly Memo[] = [];
  let editing: string | null = null;

  const done = (r: MemoResult): boolean => {
    notice.hidden = r.ok;
    if (!r.ok) notice.textContent = r.error;
    else {
      memos = r.memos;
      render();
    }
    return r.ok;
  };
  const add = (): void =>
    void api.apply({ kind: 'add', text: input.value }).then((r) => {
      if (done(r)) input.value = '';
    });
  input.addEventListener('keydown', (e) => {
    if (isEnterKey(e) && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      add();
    }
  });
  const form = el('div', 'memo-form');
  form.append(input, button('Add memo', 'btn primary', add));
  root.append(form, notice, list);

  function row(m: Memo): HTMLElement {
    const card = el('div', 'memo-card');
    const meta = el('div', 'memo-meta');
    meta.append(el('span', 'hint', when(m.at)));
    if (editing === m.id) {
      const box = el('textarea', 'memo-input');
      box.value = m.text;
      box.rows = Math.min(10, m.text.split('\n').length + 1);
      meta.append(
        button('Save', 'btn sm primary', () => void api.apply({ kind: 'edit', id: m.id, text: box.value }).then((r) => (editing = r.ok ? null : editing, done(r)))),
        button('Cancel', 'btn sm', () => ((editing = null), render())),
      );
      card.append(box, meta);
      queueMicrotask(() => box.focus());
      return card;
    }
    meta.append(
      button('Edit', 'btn sm', () => ((editing = m.id), render())),
      button('Delete', 'btn sm', () => void api.apply({ kind: 'remove', id: m.id }).then(done)),
    );
    card.append(el('div', 'memo-text', m.text), meta);
    return card;
  }

  function render(): void {
    list.replaceChildren(...(memos.length === 0 ? [el('div', 'empty-state tempty', 'No memos yet.')] : memos.map(row)));
  }

  api.onChange((next) => {
    memos = next;
    render();
  });
  void api.get().then((m) => {
    memos = m;
    render();
  });
  render();
  return { root, render };
}
