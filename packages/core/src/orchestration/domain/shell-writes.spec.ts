import { describe, expect, it } from 'vitest';
import { shellWriteTargets } from './shell-writes.js';

describe('셸 명령이 쓰는 파일', () => {
  it.each([
    ['echo hi > src/a.ts', ['src/a.ts']],
    ['echo hi >> src/a.ts', ['src/a.ts']],
    ["cat >> src/cart.js <<'EOF'\nexport const x = 1;\nEOF", ['src/cart.js']],
    ['cat > test/a.test.js << EOF\nconst f = (a) => a > 1;\nEOF', ['test/a.test.js']],
    ['printf "x" | tee src/a.ts', ['src/a.ts']],
    ['printf "x" | tee -a src/a.ts other.txt', ['src/a.ts', 'other.txt']],
    ["sed -i 's/a/b/' src/a.ts", ['src/a.ts']],
    ["sed -i.bak -e 's/a/b/' src/a.ts src/b.ts", ['src/a.ts', 'src/b.ts']],
    ['Set-Content -Path src/a.ts -Value x', ['src/a.ts']],
    ['"x" | Out-File src/a.ts', ['src/a.ts']],
    ['echo "a" 1> "src/my file.ts"', ['src/my file.ts']],
  ] as const)('%s', (cmd, want) => {
    expect(shellWriteTargets(cmd)).toEqual(want);
  });

  it.each([
    'npm test 2>&1 | tail -15',
    'npm test > /dev/null 2>&1',
    'node -e "const f = (a) => a > 1"',
    'grep -n "=>" src/a.ts',
    "echo 'a > b'",
    'ls -la',
    'cat src/a.ts',
    'git diff > NUL',
    'cmd 2>/dev/null',
  ])('쓰지 않는다: %s', (cmd) => {
    expect(shellWriteTargets(cmd)).toEqual([]);
  });

  it.each([
    ['cp a.txt ~/.zshrc', ['~/.zshrc']],
    ['cp -r src dist/out', ['dist/out']],
    ['mv a.js src/b.js', ['src/b.js']],
    ['install -m 644 a /usr/local/bin/x', ['/usr/local/bin/x']],
    ['touch src/a.ts src/b.ts', ['src/a.ts', 'src/b.ts']],
    ['truncate -s 0 src/a.ts', ['src/a.ts']],
    ['dd if=a of=src/a.bin', ['src/a.bin']],
    ['curl -sL -o ~/.local/bin/x http://e', ['~/.local/bin/x']],
    ['wget -O src/a.js http://e', ['src/a.js']],
    ['bash -c "echo x >> ~/.zshrc"', ['~/.zshrc']],
    ["sh -c 'tee ~/.profile'", ['~/.profile']],
    ['echo x >| src/a.ts', ['src/a.ts']],
    ['sed --in-place=.bak s/a/b/ src/c.js', ['src/c.js']],
    ['Set-Content -Value hi src/x.ts', ['src/x.ts']],
    ['Copy-Item a.txt -Destination $HOME/x.txt', ['$HOME/x.txt']],
    ['Move-Item a.txt b.txt', ['b.txt']],
    ['New-Item -ItemType File src/n.ts', ['src/n.ts']],
  ])('쓰는 곳을 찾는다(2026-12-13 실측: cp·curl -o·bash -c 안 리디렉션을 놓쳐 폴더 밖 쓰기를 묻지 않았다): %s', (cmd, want) => {
    expect(shellWriteTargets(cmd)).toEqual(want);
  });

  it('heredoc 본문 안의 > 는 무시한다', () => {
    expect(shellWriteTargets("cat > t.js <<'EOF'\nif (a > b) x >> y;\necho 1 > src/evil.ts\nEOF")).toEqual(['t.js']);
  });
});
