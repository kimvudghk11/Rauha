// 회의 비서를 실제 Whisper·Claude 로 시험한다: 회의 소리(16kHz 모노 wav)를 "상대" 조각으로 넣고 끝내기 → 정리 → 할 일 카드·노트.
// 사용: electron scripts/live-meeting.cjs <결과 폴더> <회의.wav> [모델 보관 폴더]
//   알약 그림(meeting-pill.png), 회의 노트(.md), 할 일 탭 그림(meeting-todo.png)을 결과 폴더에 남긴다.
// rauha 설정·기록은 임시 홈에 둔다. Claude 로그인은 CLAUDE_CONFIG_DIR(진짜 ~/.claude)로만 잇는다.
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (process.env.RAUHA_PROMPTS_DIR === undefined) process.env.RAUHA_PROMPTS_DIR = path.join(__dirname, '..', '..', '..', 'prompts');
const realHome = os.homedir();
const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-home-'));
if (process.env.RAUHA_CONFIG === undefined) {
  const claudeDir = (process.env.LIVE_CLAUDE_DIR ?? path.join(realHome, '.claude')).replace(/\\/g, '/');
  const config = path.join(fakeHome, 'config.toml');
  fs.writeFileSync(config, `default_profile = "personal"\n\n[profiles.personal]\nclaude_config_dir = "${claudeDir}"\nsync = "none"\n`);
  process.env.RAUHA_CONFIG = config;
}
// 내 이름 후보(git user.name)는 진짜 git 설정에서 읽는다
if (process.env.GIT_CONFIG_GLOBAL === undefined && fs.existsSync(path.join(realHome, '.gitconfig'))) process.env.GIT_CONFIG_GLOBAL = path.join(realHome, '.gitconfig');
process.env.USERPROFILE = fakeHome;
process.env.HOME = fakeHome;

const args = process.argv.slice(2).filter((a) => a !== '.' && !a.startsWith('-'));
const outDir = args[0];
process.env.RAUHA_MEETING_TEST = args[1];
// 받아쓰기 모델(수백 MB)은 시험마다 다시 받지 않게 정한 폴더에 둔다
app.setPath('userData', args[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-')));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-data-'));
process.env.RAUHA_DATA_DIR = dataDir;
fs.mkdirSync(path.join(fakeHome, '.rauha', 'desktop'), { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let main = null;
app.on('browser-window-created', (_e, win) => {
  if (main !== null) return;
  main = win;
  win.webContents.once('did-finish-load', async () => {
    const ev = (js) => win.webContents.executeJavaScript(js);
    await sleep(1500);
    for (let i = 0; i < 6 && (await ev(`!!document.querySelector('.veil .dialog')`)); i++) {
      await ev(`document.querySelector('.veil .dialog .btn.primary')?.click()`);
      await sleep(800);
    }
    await ev(`window.rauha.updateSettings({ firstRunDone: true, folderApproved: true })`);
    await ev(`document.querySelectorAll('.veil').forEach((n) => n.remove())`);
  });
});

void (async () => {
  const started = Date.now();
  const meetings = path.join(dataDir, 'meetings');
  while (Date.now() - started < 30 * 60_000) {
    await sleep(3000);
    const pill = path.join(dataDir, 'meeting-pill.png');
    if (fs.existsSync(pill)) fs.copyFileSync(pill, path.join(outDir, 'meeting-pill.png'));
    const notes = fs.existsSync(meetings) ? fs.readdirSync(meetings).filter((n) => n.endsWith('.md')) : [];
    const log = fs.existsSync(path.join(dataDir, 'errors.log')) ? fs.readFileSync(path.join(dataDir, 'errors.log'), 'utf8') : '';
    if (notes.length > 0 || log.includes('[회의 시험] 끝')) {
      for (const n of notes) fs.copyFileSync(path.join(meetings, n), path.join(outDir, n));
      const todos = path.join(dataDir, 'todos.json');
      if (fs.existsSync(todos)) fs.copyFileSync(todos, path.join(outDir, 'todos.json'));
      if (main !== null && !main.isDestroyed()) {
        await main.webContents.executeJavaScript(`[...document.querySelectorAll('button, [role=tab], .tab')].find((b) => b.textContent.trim() === '할 일' || b.textContent.trim() === 'Todo')?.click()`);
        await sleep(1500);
        fs.writeFileSync(path.join(outDir, 'meeting-todo.png'), (await main.webContents.capturePage()).toPNG());
      }
      break;
    }
  }
  const log = path.join(dataDir, 'errors.log');
  console.log('DONE', outDir, fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.includes('회의')).join('\n').slice(-3000) : '');
  app.quit();
})();

require(path.join(__dirname, '..', 'dist', 'main.cjs'));
