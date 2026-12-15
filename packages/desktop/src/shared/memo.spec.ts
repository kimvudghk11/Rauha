import { describe, expect, it } from 'vitest';
import { MEMO_LIMIT, MemoList } from './memo.js';

const AT = '2026-12-15T12:00:00.000Z';

describe('메모', () => {
  it('글을 앞뒤 공백을 떼고 맨 위에 더한다', () => {
    const list = MemoList.empty().add('a', '  첫 메모 ', AT).add('b', '둘째', AT);
    expect(list.toJSON().map((m) => m.text)).toEqual(['둘째', '첫 메모']);
  });

  it('빈 글이나 너무 긴 글은 더하지 않는다', () => {
    expect(() => MemoList.empty().add('a', '   ', AT)).toThrow();
    expect(() => MemoList.empty().add('a', 'x'.repeat(MEMO_LIMIT + 1), AT)).toThrow();
  });

  it('고치기와 지우기는 id 로 한다', () => {
    const list = MemoList.empty().add('a', '하나', AT).edit('a', '고침');
    expect(list.toJSON()[0]?.text).toBe('고침');
    expect(list.remove('a').toJSON()).toEqual([]);
  });

  it('저장 파일에서 읽을 때 깨진 항목은 버린다', () => {
    const list = MemoList.from([{ id: 'a', text: '좋음', at: AT }, { id: 1, text: '나쁨' }, null, { id: 'b', text: '', at: AT }]);
    expect(list.toJSON()).toEqual([{ id: 'a', text: '좋음', at: AT }]);
  });
});
