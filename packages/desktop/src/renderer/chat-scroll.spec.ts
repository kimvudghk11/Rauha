import { describe, expect, it } from 'vitest';
import { ANSWER_GAP, ChatScroll } from './chat-scroll.js';

describe('ChatScroll', () => {
  it('처음에는 맨 아래에 붙어 있다', () => {
    expect(ChatScroll.start().pinned).toBe(true);
  });

  it('맨 아래에서 조금(40px 안) 떨어진 것은 여전히 맨 아래로 본다', () => {
    const s = ChatScroll.start();
    s.observe({ top: 470, client: 500, height: 1000 });
    expect(s.pinned).toBe(true);
  });

  it('위로 올려 읽고 있으면 맨 아래가 아니다', () => {
    const s = ChatScroll.start();
    s.observe({ top: 200, client: 500, height: 1000 });
    expect(s.pinned).toBe(false);
  });

  it('다른 탭에 다녀와도 맨 아래에 있었으면 새 내용까지 포함한 맨 아래로 돌아간다', () => {
    const s = ChatScroll.start();
    s.observe({ top: 500, client: 500, height: 1000 });
    expect(s.restoreTop({ client: 500, height: 1600 })).toBe(1100);
  });

  it('다른 탭에 다녀와도 위로 올려 읽던 자리는 그대로 돌아간다', () => {
    const s = ChatScroll.start();
    s.observe({ top: 200, client: 500, height: 1000 });
    expect(s.restoreTop({ client: 500, height: 1000 })).toBe(200);
  });

  it('내용이 화면보다 짧으면 맨 아래 위치는 0이다', () => {
    expect(ChatScroll.start().restoreTop({ client: 500, height: 300 })).toBe(0);
  });

  it('새 답이 화면보다 길면 답의 시작이 위에 오게 한다(끝부분부터 보이지 않게)', () => {
    const s = ChatScroll.start();
    expect(s.answerTop({ top: 1200, size: 900, client: 600, height: 2100 })).toBe(1200 - ANSWER_GAP);
  });

  it('새 답이 화면 안에 들어오면 지금처럼 맨 아래로 간다', () => {
    const s = ChatScroll.start();
    expect(s.answerTop({ top: 1200, size: 300, client: 600, height: 1500 })).toBe(900);
  });

  it('위로 올려 읽고 있었으면 새 답이 와도 자리를 옮기지 않는다', () => {
    const s = ChatScroll.start();
    s.observe({ top: 200, client: 500, height: 1000 });
    expect(s.answerTop({ top: 1000, size: 900, client: 500, height: 1900 })).toBeNull();
  });
});
