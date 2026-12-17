import { describe, expect, it } from 'vitest';
import { DbScripts, SCRIPT_NAME_MAX, SCRIPT_TABS_MAX, SCRIPT_TEXT_MAX } from './db-scripts.js';

const names = (s: DbScripts): string[] => s.tabs().map((t) => t.name);

describe('처음 상태와 예전 값 이어받기', () => {
  it('아무것도 없으면 빈 Script 1 탭 하나가 활성이다', () => {
    const s = DbScripts.parse(null, null);
    expect(names(s)).toEqual(['Script 1']);
    expect(s.active().text).toBe('');
  });
  it('예전 단일 SQL 은 첫 탭의 글로 이어받는다', () => {
    const s = DbScripts.parse(null, 'select 1');
    expect(names(s)).toEqual(['Script 1']);
    expect(s.active().text).toBe('select 1');
  });
  it('새 형식으로 저장한 값이 있으면 예전 SQL 보다 우선한다', () => {
    const saved = JSON.stringify(DbScripts.initial('new one'));
    expect(DbScripts.parse(saved, 'old one').active().text).toBe('new one');
  });
  it('저장한 값이 깨졌으면 예전 SQL 로 첫 탭을 만든다', () => {
    expect(DbScripts.parse('{not json', 'old').active().text).toBe('old');
    expect(DbScripts.parse('[1,2]', 'old').active().text).toBe('old');
    expect(DbScripts.parse(JSON.stringify({ tabs: [] }), 'old').active().text).toBe('old');
  });
  it('예전 SQL 이 한도보다 길면 한도까지만 이어받는다', () => {
    expect(DbScripts.initial('a'.repeat(SCRIPT_TEXT_MAX + 5)).active().text).toHaveLength(SCRIPT_TEXT_MAX);
  });
});

describe('저장한 값 되살리기', () => {
  const raw = (o: unknown): string => JSON.stringify(o);
  it('저장하고 다시 읽으면 탭·글·활성 탭이 그대로다', () => {
    const s = DbScripts.initial('a').add().withText('b');
    const back = DbScripts.parse(JSON.stringify(s), null);
    expect(back.tabs()).toEqual(s.tabs());
    expect(back.active().id).toBe(s.active().id);
  });
  it('모양이 틀린 탭은 버리고 나머지는 살린다', () => {
    const s = DbScripts.parse(raw({ active: 's2', next: 3, tabs: [{ id: 's1', name: 'ok', text: 'x' }, { id: 5, name: 'bad', text: '' }, { id: 's2', name: 'two', text: 'y' }, { id: 'weird id', name: 'bad', text: '' }] }), null);
    expect(names(s)).toEqual(['ok', 'two']);
    expect(s.active().id).toBe('s2');
  });
  it('id 가 겹치는 탭은 앞의 것만 남긴다', () => {
    const s = DbScripts.parse(raw({ active: 's1', next: 2, tabs: [{ id: 's1', name: 'a', text: '' }, { id: 's1', name: 'b', text: '' }] }), null);
    expect(names(s)).toEqual(['a']);
  });
  it('활성 탭 id 가 목록에 없으면 첫 탭이 활성이다', () => {
    const s = DbScripts.parse(raw({ active: 's9', next: 3, tabs: [{ id: 's1', name: 'a', text: '' }, { id: 's2', name: 'b', text: '' }] }), null);
    expect(s.active().name).toBe('a');
  });
  it('이름이 비었거나 너무 긴 탭은 이름 규칙에 맞춰 고친다', () => {
    const s = DbScripts.parse(raw({ active: 's1', next: 3, tabs: [{ id: 's1', name: '  ', text: '' }, { id: 's2', name: 'x'.repeat(SCRIPT_NAME_MAX + 9), text: '' }] }), null);
    expect(names(s)).toEqual(['Script 1', 'x'.repeat(SCRIPT_NAME_MAX)]);
  });
  it('탭이 한도보다 많이 저장돼 있어도 한도까지만 읽는다', () => {
    const tabs = Array.from({ length: SCRIPT_TABS_MAX + 4 }, (_, i) => ({ id: `s${i + 1}`, name: `n${i}`, text: '' }));
    expect(DbScripts.parse(raw({ active: 's1', next: 99, tabs }), null).tabs()).toHaveLength(SCRIPT_TABS_MAX);
  });
  it('저장한 글이 한도보다 길면 한도까지만 읽는다', () => {
    const s = DbScripts.parse(raw({ active: 's1', next: 2, tabs: [{ id: 's1', name: 'a', text: 'z'.repeat(SCRIPT_TEXT_MAX + 1) }] }), null);
    expect(s.active().text).toHaveLength(SCRIPT_TEXT_MAX);
  });
  it('저장한 next 가 틀려도 새 탭 id 는 기존 탭과 겹치지 않는다', () => {
    const s = DbScripts.parse(raw({ active: 's7', next: 1, tabs: [{ id: 's7', name: 'a', text: '' }] }), null).add();
    expect(s.tabs().map((t) => t.id)).toEqual(['s7', 's8']);
  });
});

describe('글 바꾸기', () => {
  it('활성 탭의 글만 바꾸고 원래 객체는 그대로다', () => {
    const base = DbScripts.initial('').add();
    const first = base.tabs()[0]!;
    const next = base.withText('select 2');
    expect(next.active().text).toBe('select 2');
    expect(next.tabs()[0]).toEqual(first);
    expect(base.active().text).toBe('');
  });
  it('한도보다 긴 글은 한도까지만 둔다', () => {
    expect(DbScripts.initial().withText('a'.repeat(SCRIPT_TEXT_MAX + 1)).active().text).toHaveLength(SCRIPT_TEXT_MAX);
  });
});

describe('탭 더하기·고르기', () => {
  it('새 탭은 맨 뒤에 비어 있는 가장 작은 번호 이름으로 생기고 활성이 된다', () => {
    const s = DbScripts.initial().add();
    expect(names(s)).toEqual(['Script 1', 'Script 2']);
    expect(s.active().name).toBe('Script 2');
    expect(s.active().text).toBe('');
  });
  it('중간 번호가 비어 있으면 그 번호를 쓴다', () => {
    const three = DbScripts.initial().add().add();
    const gap = three.close(three.tabs()[1]!.id);
    expect(names(gap)).toEqual(['Script 1', 'Script 3']);
    expect(names(gap.add())).toEqual(['Script 1', 'Script 3', 'Script 2']);
  });
  it('이름을 바꿔 쓰던 번호는 비어 있는 것으로 본다', () => {
    const s = DbScripts.initial();
    expect(names(s.rename(s.active().id, 'orders').add())).toEqual(['orders', 'Script 1']);
  });
  it('이름 비교는 대소문자를 가리지 않는다', () => {
    const s = DbScripts.initial();
    expect(names(s.rename(s.active().id, 'script 2').add())).toEqual(['script 2', 'Script 1']);
  });
  it('탭이 한도에 차면 더 만들지 않고 같은 객체를 돌려준다', () => {
    let s = DbScripts.initial();
    for (let i = 1; i < SCRIPT_TABS_MAX; i += 1) s = s.add();
    expect(s.tabs()).toHaveLength(SCRIPT_TABS_MAX);
    expect(s.isFull()).toBe(true);
    expect(s.add()).toBe(s);
  });
  it('탭을 고르면 그 탭이 활성이 되고, 없는 id 는 무시한다', () => {
    const s = DbScripts.initial().add();
    const firstId = s.tabs()[0]!.id;
    expect(s.select(firstId).active().id).toBe(firstId);
    expect(s.select('s999')).toBe(s);
  });
});

describe('이름 바꾸기', () => {
  const one = DbScripts.initial().add();
  const [a, b] = one.tabs().map((t) => t.id) as [string, string];
  it('앞뒤 공백을 없애고 줄바꿈·탭은 공백 하나로 바꾼다', () => {
    expect(names(one.rename(a, '  my\n query\t1 '))[0]).toBe('my query 1');
  });
  it('최대 길이까지만 둔다', () => {
    expect(names(one.rename(a, 'x'.repeat(SCRIPT_NAME_MAX + 10)))[0]).toBe('x'.repeat(SCRIPT_NAME_MAX));
  });
  it('빈 이름은 거절하고 같은 객체를 돌려준다', () => {
    expect(one.rename(a, '   ')).toBe(one);
  });
  it('다른 탭이 쓰는 이름은 대소문자 무관하게 거절한다', () => {
    expect(one.rename(a, 'script 2')).toBe(one);
  });
  it('자기 이름의 대소문자만 바꾸는 것은 허용한다', () => {
    expect(names(one.rename(b, 'SCRIPT 2'))[1]).toBe('SCRIPT 2');
  });
  it('없는 탭 id 는 무시한다', () => {
    expect(one.rename('s999', 'x')).toBe(one);
  });
  it('이름만 바뀌고 글과 활성 탭은 그대로다', () => {
    const s = one.withText('keep');
    const r = s.rename(a, 'first');
    expect(r.active().id).toBe(s.active().id);
    expect(r.tabs()[1]!.text).toBe('keep');
  });
});

describe('탭 닫기', () => {
  const three = DbScripts.initial('1').add().withText('2').add().withText('3');
  const [t1, t2, t3] = three.tabs().map((t) => t.id) as [string, string, string];
  it('활성 탭을 닫으면 오른쪽 탭이 활성이 된다', () => {
    const s = three.select(t2).close(t2);
    expect(s.active().id).toBe(t3);
    expect(s.tabs().map((t) => t.id)).toEqual([t1, t3]);
  });
  it('맨 오른쪽 활성 탭을 닫으면 왼쪽 탭이 활성이 된다', () => {
    expect(three.close(t3).active().id).toBe(t2);
  });
  it('활성이 아닌 탭을 닫아도 활성 탭은 그대로다', () => {
    expect(three.close(t1).active().id).toBe(t3);
  });
  it('없는 탭 id 는 무시한다', () => {
    expect(three.close('s999')).toBe(three);
  });
  it('마지막 탭을 닫으면 빈 Script 1 탭이 새로 생긴다', () => {
    const only = DbScripts.initial('text');
    const s = only.close(only.active().id);
    expect(names(s)).toEqual(['Script 1']);
    expect(s.active().text).toBe('');
  });
  it('마지막 탭을 닫고 생긴 탭의 id 는 닫은 탭과 다르다', () => {
    const only = DbScripts.initial('text');
    expect(only.close(only.active().id).active().id).not.toBe(only.active().id);
  });
  it('닫은 뒤에도 원래 객체는 바뀌지 않는다', () => {
    three.close(t2);
    expect(three.tabs()).toHaveLength(3);
  });
});
