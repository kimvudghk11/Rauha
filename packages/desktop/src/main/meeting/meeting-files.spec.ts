import { describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeetingFiles } from './meeting-files.js';

const fresh = () => new MeetingFiles(mkdtempSync(join(tmpdir(), 'rauha-meet-')));

describe('회의 글 파일', () => {
  it('덧붙인 줄을 다시 읽는다', () => {
    const f = fresh();
    f.open('m1');
    f.append('m1', { speaker: 'me', atMs: 10, text: '하나' });
    f.append('m1', { speaker: 'them', atMs: 5, text: '둘' });
    expect(f.read('m1').toPrompt()).toBe('상대: 둘\n나: 하나');
  });
  it('끝나지 않은 회의 파일을 찾는다', () => {
    const f = fresh();
    f.open('a');
    f.open('b');
    expect(f.unfinished().sort()).toEqual(['a', 'b']);
  });
  it('끝낸 회의는 노트로 바뀌고 unfinished 에 없다', () => {
    const f = fresh();
    f.open('a');
    const path = f.finish('a', '# 노트');
    expect(readFileSync(path, 'utf8')).toBe('# 노트');
    expect(f.unfinished()).toEqual([]);
  });
  it('버린 회의는 파일이 없다', () => {
    const f = fresh();
    f.open('a');
    f.drop('a');
    expect(f.unfinished()).toEqual([]);
  });
  it('이상한 id 는 받지 않는다', () => {
    const f = fresh();
    expect(() => f.open('../x')).toThrow();
    expect(existsSync(join(tmpdir(), 'x.txt'))).toBe(false);
  });
});
