import { describe, expect, it } from 'vitest';
import { CommandBook } from '../../shared/command-book.js';
import { quickInput, type QuickContext } from './quick-command.js';

const files: Record<string, string> = { fix: '$ARGUMENTS 를 고쳐줘', 'ns:pr': '본문' };
const ctx = (over: Partial<QuickContext> = {}): QuickContext => ({
  jobs: [],
  limit: 3,
  usage: { session: { percent: 41.6 }, weekly: null },
  lookup: (name, args) => (files[name] === undefined ? null : files[name]!.replace('$ARGUMENTS', args)),
  ...over,
});
const book = CommandBook.initial();
const run = (text: string, c = ctx()) => quickInput(text, book, c);

describe('델피 작은 대화창의 /명령', () => {
  it('/가 아닌 글은 그대로 보낸다', () => {
    expect(run('  결제 고쳐줘 ')).toEqual({ kind: 'send', text: '결제 고쳐줘' });
  });

  it('rauha 기본 명령은 템플릿으로 펼쳐 보낸다', () => {
    const r = run('/review main');
    expect(r.kind).toBe('send');
    expect(r.kind === 'send' && r.text).toContain('main');
  });

  it('인자가 모자라면 모델에 보내지 않고 사용법을 안내한다', () => {
    expect(run('/work').kind).toBe('notice');
  });

  it('Claude Code 명령 파일은 펼쳐서 보낸다', () => {
    expect(run('/fix 결제 타임아웃')).toEqual({ kind: 'send', text: '결제 타임아웃 를 고쳐줘' });
    expect(run('/ns:pr')).toEqual({ kind: 'send', text: '본문' });
  });

  it('없는 명령은 모델에 보내지 않고 안내한다', () => {
    expect(run('/nope 1').kind).toBe('notice');
  });

  it('/만 치면 명령 목록을 안내한다', () => {
    const r = run('/');
    expect(r.kind === 'notice' && r.text).toContain('/clear');
  });

  it('//로 시작하면 한 칸 떼고 글 그대로 보낸다', () => {
    expect(run('//clear 라고 썼어')).toEqual({ kind: 'send', text: '/clear 라고 썼어' });
  });

  it('/clear·/exit·탭 명령은 앱이 할 일로 돌려준다', () => {
    expect(run('/clear')).toEqual({ kind: 'clear' });
    expect(run('/exit')).toEqual({ kind: 'close' });
    expect(run('/repo')).toEqual({ kind: 'tab', tab: 'code' });
  });

  it('/status·/queue·/usage 는 지금 상태를 안내한다', () => {
    const c = ctx({ jobs: [{ status: 'running', request: 'a' }, { status: 'queued', request: 'b' }, { status: 'queued', request: 'c' }] });
    expect(run('/status', c)).toEqual({ kind: 'notice', text: '일하는 중 1 · 허락 기다림 0 · 대기 2 (동시에 3개까지)' });
    expect(run('/queue', c)).toEqual({ kind: 'notice', text: '1. b / 2. c' });
    expect(run('/usage')).toEqual({ kind: 'notice', text: '세션(5시간) 42% · 이번 주 아직 못 읽었어요' });
  });

  it('/retry 는 마지막 요청을 다시 보내고, 없으면 안내한다', () => {
    expect(run('/retry', ctx({ jobs: [{ status: 'done', request: '배포 점검' }] }))).toEqual({ kind: 'send', text: '배포 점검' });
    expect(run('/retry').kind).toBe('notice');
  });

  it('큰 창에서만 되는 명령(/copy)은 안내만 한다', () => {
    expect(run('/copy').kind).toBe('notice');
  });
});
