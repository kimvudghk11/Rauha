// main·preload·화면을 esbuild로 묶어 dist/에 둔다. core는 소스(rauha-source)를 바로 묶는다.
import { cpSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
mkdirSync(join(dist, 'renderer'), { recursive: true });

// core가 쓰는 import.meta.url(프롬프트 폴더 찾기 등)은 번들(cjs)에서 이 값으로 바꾼다.
const metaUrl = { banner: { js: "const __importMetaUrl = require('node:url').pathToFileURL(__filename).href;" }, define: { 'import.meta.url': '__importMetaUrl' } };
// Agent SDK는 자기 폴더의 실행 파일을 찾아 쓰므로 묶지 않고 node_modules에서 읽는다.
const runtimeExternal = ['electron', '@anthropic-ai/claude-agent-sdk', '@playwright/mcp', '@lydell/node-pty', '@huggingface/transformers'];

// DB 탭의 SQLite 자식 프로세스 코드: 한 줄짜리 CJS 로 묶어 main 번들에 문자열로 넣는다(파일을 따로 싣지 않으니 asar 안에서도 된다).
const dbChild = await build({ entryPoints: [join(src, 'main', 'db', 'sqlite-child.ts')], bundle: true, platform: 'node', format: 'cjs', minify: true, write: false, conditions: ['rauha-source'], logLevel: 'warning' });
const dbChildSource = dbChild.outputFiles[0].text;

// 전체 찾기 worker 코드(정규식이 멈추면 main 이 worker 째 끊는다): 같은 방식으로 문자열로 넣는다.
const searchWorker = await build({ entryPoints: [join(src, 'main', 'code', 'search-worker.ts')], bundle: true, platform: 'node', format: 'cjs', minify: true, write: false, conditions: ['rauha-source'], logLevel: 'warning' });
const searchWorkerSource = searchWorker.outputFiles[0].text;

// DB 탭: Amazon RDS 루트 CA 묶음(서버 SSL 인증서 확인용). 파일 내용을 main 번들에 문자열로 넣는다.
const rdsCaBundle = readFileSync(join(src, 'main', 'db', 'certs', 'aws-rds-global-bundle.pem'), 'utf8');

const common = { bundle: true, sourcemap: true, conditions: ['rauha-source'], logLevel: 'warning' };

await Promise.all([
  build({ ...common, entryPoints: [join(src, 'main', 'main.ts')], outfile: join(dist, 'main.cjs'), platform: 'node', format: 'cjs', external: runtimeExternal, ...metaUrl, define: { ...metaUrl.define, __DB_CHILD_SOURCE__: JSON.stringify(dbChildSource), __SEARCH_WORKER_SOURCE__: JSON.stringify(searchWorkerSource), __RDS_CA_BUNDLE__: JSON.stringify(rdsCaBundle) } }),
  // 코드 탭의 정의로 이동·참조·진단: typescript 를 묶은 worker 파일(3.6MB, 처음 쓸 때만 읽는다). asar 밖(app.asar.unpacked)에 풀어 둔다.
  build({ bundle: true, minify: true, conditions: ['rauha-source'], logLevel: 'warning', entryPoints: [join(src, 'main', 'code', 'ts', 'ts-worker.ts')], outfile: join(dist, 'ts-worker.cjs'), platform: 'node', format: 'cjs' }),
  build({ ...common, entryPoints: [join(src, 'preload', 'preload.ts')], outfile: join(dist, 'preload.cjs'), platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: [join(src, 'renderer', 'app.ts')], outfile: join(dist, 'renderer', 'app.js'), platform: 'browser', format: 'iife' }),
  // 바탕화면 델피 창(따로 뜨는 작은 투명 창)과 그 창 전용 preload
  build({ ...common, entryPoints: [join(src, 'preload', 'pet-preload.ts')], outfile: join(dist, 'pet-preload.cjs'), platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: [join(src, 'renderer', 'pet.ts')], outfile: join(dist, 'renderer', 'pet.js'), platform: 'browser', format: 'iife' }),
  // 떠 있는 질문 창(화면 보고 묻기)과 그 창 전용 preload
  build({ ...common, entryPoints: [join(src, 'preload', 'ask-preload.ts')], outfile: join(dist, 'ask-preload.cjs'), platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: [join(src, 'renderer', 'ask.ts')], outfile: join(dist, 'renderer', 'ask.js'), platform: 'browser', format: 'iife' }),
  // 바탕화면 델피 빠른 창(허락·이어 묻기·할 일·메모)
  build({ ...common, entryPoints: [join(src, 'preload', 'quick-preload.ts')], outfile: join(dist, 'quick-preload.cjs'), platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: [join(src, 'renderer', 'quick.ts')], outfile: join(dist, 'renderer', 'quick.js'), platform: 'browser', format: 'iife' }),
  build({ ...common, entryPoints: [join(src, 'preload', 'meeting-preload.ts')], outfile: join(dist, 'meeting-preload.cjs'), platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: [join(src, 'renderer', 'meeting.ts')], outfile: join(dist, 'renderer', 'meeting.js'), platform: 'browser', format: 'iife' }),
]);
for (const file of ['index.html', 'pet.html', 'pet.css', 'ask.html', 'ask.css', 'quick.html', 'quick.css', 'meeting.html', 'meeting.css', 'styles.css', 'ui.css', 'chat.css', 'git.css', 'commands.css', 'data-tabs.css', 'todo.css', 'blog.css', 'code.css', 'api.css', 'docker.css', 'aws.css', 'db.css', 'changes.css', 'terminal.css']) cpSync(join(src, 'renderer', file), join(dist, 'renderer', file));
// xterm.js 의 기본 CSS(터미널 칸 배치). 번들하지 않고 앱 안 파일로 복사한다(CSP: style-src 'self').
cpSync(join(dirname(createRequire(import.meta.url).resolve('@xterm/xterm/package.json')), 'css', 'xterm.css'), join(dist, 'renderer', 'xterm.css'));
// 타입 검사에 쓰는 typescript 의 lib.*.d.ts (dist/ts-lib/)
const tsLib = join(dirname(createRequire(import.meta.url).resolve('typescript')));
mkdirSync(join(dist, 'ts-lib'), { recursive: true });
for (const file of readdirSync(tsLib)) if (/^lib\.([\w.-]+\.)?d\.ts$/.test(file)) cpSync(join(tsLib, file), join(dist, 'ts-lib', file));
