import { randomUUID } from 'node:crypto';
import { MemoList, type Memo, type MemoResult } from '../../shared/memo.js';
import { JsonFile } from './json-file.js';

export type MemoOp = { readonly kind: 'add'; readonly text: unknown } | { readonly kind: 'edit'; readonly id: unknown; readonly text: unknown } | { readonly kind: 'remove'; readonly id: unknown };

/** 메모를 앱 데이터 폴더의 memos.json 하나에 둔다. 불러오기 → 메서드 → 저장만 한다. */
export class MemoService {
  private readonly json: JsonFile;
  private list: Promise<MemoList> | null = null;

  constructor(
    file: string,
    private readonly onChange: (memos: readonly Memo[]) => void,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {
    this.json = new JsonFile(file);
  }

  async get(): Promise<readonly Memo[]> {
    return (await this.load()).toJSON();
  }

  async apply(raw: unknown): Promise<MemoResult> {
    const op = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<MemoOp> & { id?: unknown; text?: unknown };
    let next: MemoList;
    try {
      const list = await this.load();
      if (op.kind === 'add') next = list.add(randomUUID(), op.text, this.now());
      else if (op.kind === 'edit' && typeof op.id === 'string') next = list.edit(op.id, op.text);
      else if (op.kind === 'remove' && typeof op.id === 'string') next = list.remove(op.id);
      else return { ok: false, error: 'Unknown memo request.' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    this.list = Promise.resolve(next);
    await this.json.write(next.toJSON());
    this.onChange(next.toJSON());
    return { ok: true, memos: next.toJSON() };
  }

  private load(): Promise<MemoList> {
    this.list ??= this.json.read().then((r) => (r.kind === 'ok' ? MemoList.from(r.value) : MemoList.empty()));
    return this.list;
  }
}
