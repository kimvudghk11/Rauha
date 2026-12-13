// 화면 보고 묻기(떠 있는 질문 창)를 실제 Claude 로 시험하고 질문 창 그림을 남긴다.
// 사용: electron scripts/live-screen-ask.cjs <사진 폴더> "<질문>"
//   RAUHA_WORK_DIR 로 작업 폴더를 정한다. 사용자 화면은 찍지 않고 rauha 본 창을 화면 대신 찍는다(main 의 RAUHA_SCREEN_ASK_TEST).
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
process.env.USERPROFILE = fakeHome;
process.env.HOME = fakeHome;
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-')));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-data-'));
process.env.RAUHA_DATA_DIR = dataDir;
fs.mkdirSync(path.join(fakeHome, '.rauha', 'desktop'), { recursive: true });

const args = process.argv.slice(2).filter((a) => a !== '.' && !a.startsWith('-'));
const outDir = args[0];
process.env.RAUHA_SCREEN_ASK_TEST = args[1] ?? '이 화면이 뭐야?';
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let first = true;
app.on('browser-window-created', (_e, win) => {
  if (!first) return;
  first = false;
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

// main 이 남기는 그림을 기다렸다가 옮기고 끝낸다(15분까지)
void (async () => {
  const started = Date.now();
  while (Date.now() - started < 15 * 60_000) {
    await sleep(2000);
    for (const name of ['screen-ask-open.png', 'screen-ask-answer.png']) {
      const from = path.join(dataDir, name);
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(outDir, name));
    }
    if (fs.existsSync(path.join(dataDir, 'screen-ask-answer.png'))) break;
  }
  const log = path.join(dataDir, 'errors.log');
  console.log('DONE', outDir, fs.existsSync(log) ? fs.readFileSync(log, 'utf8').slice(-2000) : '');
  app.quit();
})();

require(path.join(__dirname, '..', 'dist', 'main.cjs'));
