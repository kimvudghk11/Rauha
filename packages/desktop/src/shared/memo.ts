export const MEMO_LIMIT = 4000;

export interface Memo {
  readonly id: string;
  readonly text: string;
  readonly at: string;
}

export type MemoResult = { readonly ok: true; readonly memos: readonly Memo[] } | { readonly ok: false; readonly error: string };

function clean(text: unknown): string {
  const t = typeof text === 'string' ? text.trim() : '';
  if (t === '') throw new Error('Write something first.');
  if (t.length > MEMO_LIMIT) throw new Error(`A memo can be up to ${MEMO_LIMIT} characters.`);
  return t;
}

/** 할 일 탭의 메모 모음. 새 메모가 맨 위다. */
export class MemoList {
  private constructor(private readonly items: readonly Memo[]) {}

  static empty(): MemoList {
    return new MemoList([]);
  }

  static from(json: unknown): MemoList {
    if (!Array.isArray(json)) return MemoList.empty();
    const ok = json.filter((m): m is Memo => typeof m === 'object' && m !== null && typeof m.id === 'string' && typeof m.text === 'string' && m.text.trim() !== '' && typeof m.at === 'string');
    return new MemoList(ok.map((m) => ({ id: m.id, text: m.text, at: m.at })));
  }

  add(id: string, text: unknown, at: string): MemoList {
    return new MemoList([{ id, text: clean(text), at }, ...this.items]);
  }

  edit(id: string, text: unknown): MemoList {
    const t = clean(text);
    return new MemoList(this.items.map((m) => (m.id === id ? { ...m, text: t } : m)));
  }

  remove(id: string): MemoList {
    return new MemoList(this.items.filter((m) => m.id !== id));
  }

  toJSON(): readonly Memo[] {
    return this.items;
  }
}
