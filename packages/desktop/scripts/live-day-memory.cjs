// 하루 기억 실전 시험: 오늘 오전 기록(슬랙·문서·회의)을 미리 넣고, 앱을 띄워 실제 맨 앞 창이 쌓이는지 본 뒤
// "스탠드업"을 물어 답에 앱·창 기록과 회의 노트가 들어가는지 사진과 글로 남긴다.
// 사용: electron scripts/live-day-memory.cjs <사진 폴더> [회의 노트 .md]
//   RAUHA_WORK_DIR 로 작업 폴더(사본)를 정한다. LIVE_RECORD_SEC(기본 75)초 동안 실제 창을 기록한다.
// rauha 설정·기록은 임시 홈에 둔다. Claude 로그인은 CLAUDE_CONFIG_DIR(진짜 ~/.claude)로만 잇는다.
const { app, BrowserWindow, dialog } = require('electron');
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
// 내 커밋을 알아보려면 진짜 git 이름이 필요하다
if (process.env.GIT_CONFIG_GLOBAL === undefined) process.env.GIT_CONFIG_GLOBAL = path.join(realHome, '.gitconfig');
process.env.USERPROFILE = fakeHome;
process.env.HOME = fakeHome;
process.env.RAUHA_DAY_MEMORY_TICK_MS ??= '2000';
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-')));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-data-'));
process.env.RAUHA_DATA_DIR = dataDir;
fs.mkdirSync(path.join(fakeHome, '.rauha', 'desktop'), { recursive: true });
BrowserWindow.prototype.show = function () {};
BrowserWindow.prototype.showInactive = function () {};
// 켤 때 묻는 창은 "켜기"로 답한다
dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
// 시험하는 동안 PC 를 안 만져도 자리 비움(5분)으로 건너뛰지 않게 한다
app.whenReady().then(() => { require('electron').powerMonitor.getSystemIdleTime = () => 0; });

const args = process.argv.slice(2).filter((a) => a !== '.' && !a.startsWith('-'));
const outDir = args[0];
fs.mkdirSync(outDir, { recursive: true });

// 오늘 오전(9시~12시) 기록을 미리 넣는다: 실제로 쓰면 이렇게 남는다
const day = new Date();
const at = (h, m) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
const pad = (n) => String(n).padStart(2, '0');
const today = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
const seed = [
  { app: 'Slack', title: '#backend-결제 - 회사 워크스페이스', start: at(9, 2), end: at(9, 25) },
  { app: 'Notion', title: '결제 API v2 설계 문서', start: at(9, 25), end: at(10, 10) },
  { app: 'Zoom', title: '주간 백엔드 회의', start: at(10, 30), end: at(11, 5) },
  { app: 'Chrome', title: 'PG사 웹훅 재시도 정책 - 개발자 센터', start: at(11, 5), end: at(11, 30) },
  { app: 'Slack', title: '김지은 (DM)', start: at(11, 30), end: at(11, 42) },
];
fs.mkdirSync(path.join(dataDir, 'activity'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'activity', `${today}.jsonl`), seed.map((s) => JSON.stringify(s)).join('\n') + '\n');
if (args[1] !== undefined) {
  fs.mkdirSync(path.join(dataDir, 'meetings'), { recursive: true });
  fs.copyFileSync(args[1], path.join(dataDir, 'meetings', `${today}-1100-weekly.md`));
}

const [W, H] = (process.env.LIVE_SIZE ?? '1300x900').split('x').map(Number);
const RECORD_MS = Number(process.env.LIVE_RECORD_SEC ?? '75') * 1000;
const LIMIT_MS = Number(process.env.LIVE_LIMIT_MIN ?? '10') * 60_000;
const QUESTION = process.env.LIVE_QUESTION ?? '오늘 스탠드업 정리해줘';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => {
  console.log('LIVE', JSON.stringify(o));
  fs.appendFileSync(path.join(outDir, 'log.jsonl'), JSON.stringify(o) + '\n');
};

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', () => void run(win));
});

async function run(win) {
  const wc = win.webContents;
  wc.setBackgroundThrottling(false);
  const ev = (js) => wc.executeJavaScript(js);
  const shot = async (name) => fs.writeFileSync(path.join(outDir, name), (await wc.capturePage()).toPNG());
  try {
    win.setContentSize(W, H);
    await sleep(2500);
    for (let i = 0; i < 6 && (await ev(`!!document.querySelector('.veil .dialog')`)); i++) {
      await ev(`document.querySelector('.veil .dialog .btn.primary')?.click()`);
      await sleep(800);
    }
    await ev(`window.rauha.updateSettings({ firstRunDone: true, folderApproved: true })`);
    await ev(`document.querySelectorAll('.veil').forEach((n) => n.remove())`);
    const on = await ev(`window.rauha.updateSettings({ dayMemory: { enabled: true, titles: true, excluded: [] } }).then((s) => s.dayMemory)`);
    log({ dayMemory: on });
    await sleep(RECORD_MS);
    const lines = await ev(`window.rauha.dayMemory.today()`);
    log({ today: lines });
    fs.writeFileSync(path.join(outDir, 'activity.jsonl'), fs.readFileSync(path.join(dataDir, 'activity', `${today}.jsonl`), 'utf8'));

    // 설정의 하루 기억 칸: 오늘 기록 보기를 눌러 찍는다
    await ev(`document.querySelector('button[title^="Settings"]')?.click()`);
    await sleep(1500);
    const found = await ev(`(() => { const p = [...document.querySelectorAll('.pane .ph')].find((h) => h.textContent.trim() === 'Day memory')?.parentElement; if (!p) return false; [...p.querySelectorAll('button')].find((b) => b.textContent === "Today's log")?.click(); return true; })()`);
    await sleep(800);
    await ev(`[...document.querySelectorAll('.pane .ph')].find((h) => h.textContent.trim() === 'Day memory')?.parentElement.scrollIntoView()`);
    await sleep(500);
    log({ settingsSection: found });
    await shot('settings-day-memory.png');

    // 채팅으로 돌아가 스탠드업을 묻는다
    await ev(`document.querySelector('button[title^="Chat"]')?.click()`);
    await sleep(1000);
    const before = new Set(await ev(`window.rauha.boardNow().then((b) => b.jobs.map((j) => j.id))`));
    await ev(`(() => { const t = document.querySelector('.composer textarea'); t.value = ${JSON.stringify(QUESTION)}; t.dispatchEvent(new Event('input')); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })); })()`);
    const started = Date.now();
    let job = null;
    while (Date.now() - started < LIMIT_MS) {
      await sleep(3000);
      const jobs = await ev(`window.rauha.boardNow().then((b) => b.jobs)`);
      job = jobs.find((j) => !before.has(j.id)) ?? null;
      if (job !== null && (job.status === 'done' || job.status === 'stopped' || job.status === 'waiting')) break;
    }
    await sleep(1500);
    for (let t = 0; t < 2; t++) {
      await ev(`(() => { const m = document.querySelector('.msgs'); const a = m.lastElementChild; if (!a) return; m.scrollTop += a.getBoundingClientRect().top - m.getBoundingClientRect().top - 12; })()`);
      await sleep(700);
    }
    for (let p = 1; p <= 4; p++) {
      await shot(`standup-${p}.png`);
      const more = await ev(`(() => { const m = document.querySelector('.msgs'); const b = m.scrollTop; m.scrollTop += m.clientHeight - 60; return m.scrollTop > b + 5; })()`);
      if (!more) break;
      await sleep(400);
    }
    log({ question: QUESTION, secs: Math.round((Date.now() - started) / 1000), status: job?.status ?? 'none', sessionLine: job?.sessionLine ?? null, resultChars: job?.result?.length ?? 0 });
    if (job?.result) fs.writeFileSync(path.join(outDir, 'standup.md'), job.result);
    if (job?.status === 'running' || job?.status === 'waiting') await ev(`window.rauha.stop(${JSON.stringify(job.id)})`).catch(() => {});
    console.log('SHOTS', outDir);
  } catch (e) {
    console.error(e);
  }
  app.quit();
}

require(path.join(__dirname, '..', 'dist', 'main.cjs'));
