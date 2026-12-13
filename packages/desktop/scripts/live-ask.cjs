// 실제 Claude 로 질문을 넣고 답 화면을 사진으로 남긴다(깊은 질문으로 앱을 시험할 때).
// 사용: electron scripts/live-ask.cjs <사진 폴더> <질문 파일(한 줄에 하나, 빈 줄은 건너뜀)>
//   RAUHA_WORK_DIR 로 작업 폴더를 정한다(원본 대신 사본을 쓴다). 창 크기는 LIVE_SIZE=1300x900.
// rauha 설정·기록은 임시 홈에 둔다. Claude 로그인은 CLAUDE_CONFIG_DIR(진짜 ~/.claude)로만 잇는다.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 개발 실행에는 패키지 자원 폴더가 없다: 저장소의 prompts/ 를 쓴다(없으면 시작하다 멈춘다)
if (process.env.RAUHA_PROMPTS_DIR === undefined) process.env.RAUHA_PROMPTS_DIR = path.join(__dirname, '..', '..', '..', 'prompts');
const realHome = os.homedir();
const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-home-'));
// 임시 홈이라도 Claude 계정 폴더는 로그인된 ~/.claude 로 잇는다(LIVE_CLAUDE_DIR 로 바꿀 수 있다)
if (process.env.RAUHA_CONFIG === undefined) {
  const claudeDir = (process.env.LIVE_CLAUDE_DIR ?? path.join(realHome, '.claude')).replace(/\\/g, '/');
  const config = path.join(fakeHome, 'config.toml');
  fs.writeFileSync(config, `default_profile = "personal"\n\n[profiles.personal]\nclaude_config_dir = "${claudeDir}"\nsync = "none"\n`);
  process.env.RAUHA_CONFIG = config;
}
process.env.USERPROFILE = fakeHome;
process.env.HOME = fakeHome;
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-')));
process.env.RAUHA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-live-data-'));
fs.mkdirSync(path.join(fakeHome, '.rauha', 'desktop'), { recursive: true });
BrowserWindow.prototype.show = function () {};
BrowserWindow.prototype.showInactive = function () {};

const args = process.argv.slice(2).filter((a) => a !== '.' && !a.startsWith('-'));
const outDir = args[0];
const prompts = fs.readFileSync(args[1], 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s !== '' && !s.startsWith('#'));
fs.mkdirSync(outDir, { recursive: true });
const [W, H] = (process.env.LIVE_SIZE ?? '1300x900').split('x').map(Number);
const LIMIT_MS = Number(process.env.LIVE_LIMIT_MIN ?? '15') * 60_000;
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
    log({ auth: await ev(`window.rauha.auth.check()`).catch((e) => String(e)) });
    for (const [i, prompt] of prompts.entries()) {
      const n = String(i + 1).padStart(2, '0');
      const before = new Set((await ev(`window.rauha.boardNow().then((b) => b.jobs.map((j) => j.id))`)));
      // "!click 글" 줄은 입력 대신 그 글이 적힌 마지막 단추를 누른다(Go deeper·Retry 등). 눌러서 생긴 새 일을 똑같이 기다린다.
      if (prompt.startsWith('!click ')) {
        const label = prompt.slice(7).trim();
        const clicked = await ev(`(() => { const b = [...document.querySelectorAll('.msgs button')].filter((x) => x.textContent.trim() === ${JSON.stringify(label)} && !x.disabled).pop(); b?.click(); return !!b; })()`);
        log({ n, click: label, found: clicked });
      } else await ev(`(() => { const t = document.querySelector('.composer textarea'); t.value = ${JSON.stringify(prompt)}; t.dispatchEvent(new Event('input')); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })); })()`);
      const started = Date.now();
      let job = null;
      let midShot = false;
      while (Date.now() - started < LIMIT_MS) {
        await sleep(3000);
        const jobs = await ev(`window.rauha.boardNow().then((b) => b.jobs)`);
        job = jobs.find((j) => !before.has(j.id)) ?? null;
        if (job === null) continue;
        // 일하는 중 화면을 한 번 남긴다(과정이 보이는지)
        if (!midShot && Date.now() - started > 20_000 && job.status === 'running') {
          await ev(`document.querySelector('.msgs').scrollTop = 1e9`);
          await shot(`${n}-working.png`);
          midShot = true;
        }
        if (job.status === 'done' || job.status === 'stopped' || job.status === 'waiting') break;
      }
      const secs = Math.round((Date.now() - started) / 1000);
      await sleep(1500);
      // 앱이 답을 붙인 뒤 스스로 머문 자리(긴 답이면 답의 시작이 보여야 한다)
      await shot(`${n}-landed.png`);
      // 답 카드 맨 위부터 한 화면씩 내려가며 찍는다(많아야 5장)
      // 앱이 맨 아래로 붙이는 동작이 끝난 뒤에 올린다(바로 올리면 다시 맨 아래로 내려간다)
      for (let t = 0; t < 2; t++) {
        await ev(`(() => { const m = document.querySelector('.msgs'); const a = m.lastElementChild; if (!a) return; m.scrollTop += a.getBoundingClientRect().top - m.getBoundingClientRect().top - 12; })()`);
        await sleep(700);
      }
      for (let p = 1; p <= 5; p++) {
        await shot(`${n}-answer-${p}.png`);
        const more = await ev(`(() => { const m = document.querySelector('.msgs'); const before = m.scrollTop; m.scrollTop += m.clientHeight - 60; return m.scrollTop > before + 5; })()`);
        if (!more) break;
        await sleep(400);
      }
      log({
        n,
        prompt,
        secs,
        status: job?.status ?? 'none',
        stopReason: job?.stopReason ?? null,
        roleName: job?.roleName ?? null,
        answeredBy: job?.answeredBy ?? null,
        toolsLine: job?.toolsLine ?? null,
        sessionLine: job?.sessionLine ?? null,
        steps: job?.steps?.length ?? 0,
        resultChars: job?.result?.length ?? 0,
      });
      if (job?.result) fs.writeFileSync(path.join(outDir, `${n}-answer.md`), job.result);
      if (job?.status === 'waiting') {
        // 허락 카드: 원본 명령을 펼쳐 찍고 글로도 남긴다(왜 물었는지 보려고)
        await ev(`document.querySelectorAll('.ask-tray details').forEach((d) => (d.open = true))`);
        await sleep(400);
        await shot(`${n}-ask.png`);
        log({ n, ask: await ev(`document.querySelector('.ask-tray')?.innerText ?? ''`) });
      }
      if (job?.status === 'waiting' || (job && job.status === 'running')) {
        await ev(`window.rauha.stop(${JSON.stringify(job?.id)})`).catch(() => {});
      }
    }
    console.log('SHOTS', outDir);
  } catch (e) {
    console.error(e);
  }
  app.quit();
}

require(path.join(__dirname, '..', 'dist', 'main.cjs'));
