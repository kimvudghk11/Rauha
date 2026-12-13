import type { AskBridge, AskView } from '../shared/ask-ipc.js';
import { answerMarkdown } from '../shared/answer-markdown.js';
import { parseMarkdown } from '../shared/markdown.js';
import { SCREEN_PERMISSION_HINT } from '../shared/screen-ask.js';
import { el, isEnterKey } from './dom.js';
import { renderMarkdown } from './markdown-view.js';

/** 떠 있는 질문 창 화면. 글은 전부 textContent 로만 넣는다. */
const ask = (window as unknown as { ask: AskBridge }).ask;
const root = document.getElementById('ask') as HTMLElement;

const top = el('div', 'ask-top');
const shot = el('div', 'ask-shot');
const input = el('textarea', 'ask-input');
input.placeholder = 'Ask about your screen…  (Enter to send, Esc to close)';
input.rows = 1;
top.append(shot, input);
const last = el('div', 'ask-last');
const body = el('div', 'ask-body');
root.append(top, last, body);

/** 이번 질문에 화면을 붙일지(✕ 로 뺀다) */
let withShot = true;
let view: AskView | null = null;

const link = (label: string, go: () => void): HTMLElement => {
  const b = el('button', 'ask-link', label);
  b.addEventListener('click', go);
  return b;
};

function paintShot(v: AskView): void {
  shot.replaceChildren();
  shot.className = 'ask-shot';
  if (v.capture.kind === 'ok' && withShot) {
    const img = el('img');
    img.src = v.capture.thumb;
    img.alt = 'Screen to send';
    const x = el('button', 'x', '✕');
    x.title = 'Don’t send the screen';
    x.addEventListener('click', () => {
      withShot = false;
      paint();
      input.focus();
    });
    shot.append(img, x);
    return;
  }
  shot.className = 'ask-note';
  if (v.capture.kind === 'denied') shot.append(el('div', undefined, SCREEN_PERMISSION_HINT), link('Open settings', () => ask.openPermission()));
  else if (v.capture.kind === 'failed') shot.append(el('div', undefined, 'Couldn’t capture the screen. You can still ask.'));
  else shot.append(el('div', undefined, 'Screen not attached.'));
}

function paintBody(v: AskView): void {
  const s = v.state;
  const open = (label: string) => link(label, () => ask.openMain());
  const line = (...parts: (HTMLElement | string)[]) => {
    const d = el('div', 'ask-line');
    d.append(...parts);
    return d;
  };
  if (s.kind === 'idle') body.replaceChildren();
  else if (s.kind === 'working') body.replaceChildren(line(el('span', 'spinner'), s.line ?? 'Looking…'));
  else if (s.kind === 'approval') body.replaceChildren(line('rauha needs your OK to continue.', open('Open')));
  else if (s.kind === 'refused') body.replaceChildren(line(s.reason, open('Open rauha')));
  else if (s.kind === 'stopped') body.replaceChildren(line(s.reason, open('Open rauha')));
  else {
    const md = renderMarkdown(parseMarkdown(answerMarkdown(s.markdown)), { path: '', loadImage: () => Promise.reject(new Error('No images in answers')) });
    md.classList.add('md-chat');
    const foot = el('div', 'ask-foot');
    foot.append(open('Continue in rauha →'));
    body.replaceChildren(md, foot);
  }
}

function paint(): void {
  if (view === null) return;
  paintShot(view);
  last.replaceChildren(...(view.hasLast && view.state.kind === 'idle' ? [link('Last answer', () => ask.lastAnswer())] : []));
  paintBody(view);
  // 창 높이에 묶인 바깥 칸(root)이 아니라 안쪽 내용의 실제 높이로 잰다(답이 길면 main 이 화면 60% 까지 늘린다)
  requestAnimationFrame(() => ask.fit(top.offsetHeight + last.offsetHeight + body.scrollHeight + 2));
}

ask.onView((v) => {
  if (v.fresh) {
    withShot = true;
    input.value = '';
  }
  // 다시 열거나 앞 답으로 돌아가면 그 질문 글을 입력칸에 보인다
  if (!v.fresh && v.question !== null) input.value = v.question;
  view = v;
  paint();
  if (v.fresh) input.focus();
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    ask.hide();
    return;
  }
  if (isEnterKey(e) && !e.shiftKey) {
    e.preventDefault();
    const text = input.value.trim();
    if (text === '') return;
    ask.submit(text, withShot && view?.capture.kind === 'ok');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') ask.hide();
});
