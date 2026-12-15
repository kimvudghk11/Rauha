import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoService } from './memo-service.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'rauha-memo-'));
  dirs.push(dir);
  const file = join(dir, 'memos.json');
  const seen: number[] = [];
  return { file, seen, service: new MemoService(file, (m) => seen.push(m.length), () => '2026-12-15T00:00:00.000Z') };
}

describe('메모 저장', () => {
  it('더한 메모를 파일에 쓰고, 바뀔 때마다 알린다', async () => {
    const t = setup();
    const r = await t.service.apply({ kind: 'add', text: '내일 배포 전 확인' });
    expect(r.ok).toBe(true);
    expect(JSON.parse(readFileSync(t.file, 'utf8'))[0].text).toBe('내일 배포 전 확인');
    expect(t.seen).toEqual([1]);
  });

  it('잘못된 요청은 저장하지 않고 이유를 돌려준다', async () => {
    const t = setup();
    expect(await t.service.apply({ kind: 'add', text: '  ' })).toEqual({ ok: false, error: 'Write something first.' });
    expect(await t.service.apply({ kind: 'drop' })).toEqual({ ok: false, error: 'Unknown memo request.' });
    expect(t.seen).toEqual([]);
  });

  it('고치고 지운다', async () => {
    const t = setup();
    const added = await t.service.apply({ kind: 'add', text: '하나' });
    const id = added.ok ? added.memos[0]!.id : '';
    await t.service.apply({ kind: 'edit', id, text: '고침' });
    expect((await t.service.get())[0]?.text).toBe('고침');
    await t.service.apply({ kind: 'remove', id });
    expect(await t.service.get()).toEqual([]);
  });
});
