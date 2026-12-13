import { describe, expect, it } from 'vitest';
import { AskDraft, askPanelState, DEFAULT_ASK_SHORTCUT, fitCapture, parseShortcut, shortcutTakenNotice } from './screen-ask.js';

describe('화면 보고 묻기 규칙', () => {
  it('수정키와 키 하나로 된 단축키만 받고 표기를 맞춘다', () => {
    expect(parseShortcut('ctrl+shift+space')).toBe('Ctrl+Shift+Space');
    expect(parseShortcut('CommandOrControl+Shift+Space')).toBe('CommandOrControl+Shift+Space');
    expect(parseShortcut(' alt + q ')).toBe('Alt+Q');
    expect(parseShortcut('Cmd+F12')).toBe('Cmd+F12');
    expect(parseShortcut('Space')).toBeNull();
    expect(parseShortcut('Ctrl+Shift')).toBeNull();
    expect(parseShortcut('Ctrl+A+B')).toBeNull();
    expect(parseShortcut('Ctrl+Ctrl+A')).toBeNull();
    expect(parseShortcut('Ctrl+Banana')).toBeNull();
    expect(parseShortcut(42)).toBeNull();
    expect(parseShortcut(DEFAULT_ASK_SHORTCUT)).toBe(DEFAULT_ASK_SHORTCUT);
  });

  it('큰 화면은 긴 변 1920 으로 줄이고 작은 화면은 그대로 둔다', () => {
    expect(fitCapture(5120, 2880)).toEqual({ width: 1920, height: 1080 });
    expect(fitCapture(1440, 2560)).toEqual({ width: 1080, height: 1920 });
    expect(fitCapture(1280, 800)).toEqual({ width: 1280, height: 800 });
  });

  it('썸네일을 빼면 화면 없이 질문만 보낸다', () => {
    const d = AskDraft.start({ kind: 'ok', thumb: 'data:image/jpeg;base64,x' });
    expect(d.sendsShot).toBe(true);
    expect(d.withoutShot().sendsShot).toBe(false);
    expect(d.sendsShot).toBe(true);
    expect(AskDraft.start({ kind: 'denied' }).sendsShot).toBe(false);
    expect(AskDraft.start({ kind: 'failed' }).sendsShot).toBe(false);
  });

  it('일 상태를 질문 창 상태로 바꾼다', () => {
    const base = { result: null, lastLine: null, stopReason: null };
    expect(askPanelState(null)).toEqual({ kind: 'idle' });
    expect(askPanelState({ ...base, status: 'queued' })).toEqual({ kind: 'working', line: null });
    expect(askPanelState({ ...base, status: 'running', lastLine: 'Reading src/a.ts' })).toEqual({ kind: 'working', line: 'Reading src/a.ts' });
    expect(askPanelState({ ...base, status: 'waiting' })).toEqual({ kind: 'approval' });
    expect(askPanelState({ ...base, status: 'done', result: '**원인**' })).toEqual({ kind: 'answer', markdown: '**원인**' });
    expect(askPanelState({ ...base, status: 'stopped', stopReason: '사용자가 멈춤' })).toEqual({ kind: 'stopped', reason: '사용자가 멈춤' });
    expect(askPanelState({ ...base, status: 'stopped' })).toEqual({ kind: 'stopped', reason: 'Stopped.' });
  });

  it('단축키를 못 쓰면 무엇을 바꾸면 되는지 알린다', () => {
    expect(shortcutTakenNotice('Ctrl+Shift+Space').body).toMatch(/Ctrl\+Shift\+Space.*Settings/);
  });
});

describe('붙이지 않은 화면', () => {
  it('다시 연 질문 창처럼 화면이 없으면 보내지 않는다', () => {
    expect(AskDraft.start({ kind: 'none' }).sendsShot).toBe(false);
  });
});
