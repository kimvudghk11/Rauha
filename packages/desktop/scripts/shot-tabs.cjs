// 탭 화면을 사진으로 남긴다(눈으로 고칠 곳을 찾을 때). measure-ui 처럼 창을 띄우지 않고 임시 홈·가짜 팀으로 돌린다.
// 사용: electron scripts/shot-tabs.cjs <사진 폴더> [장면,장면,...] [너비,너비,...]
// 장면 이름: ext-connectors, ext-mcp, ext-plugins, ext-skills, ext-marketplaces, settings
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.RAUHA_FAKE_TEAM = '1';
const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-shot-home-'));
process.env.USERPROFILE = fakeHome;
process.env.HOME = fakeHome;
process.env.APPDATA = path.join(fakeHome, 'AppData', 'Roaming');
process.env.LOCALAPPDATA = path.join(fakeHome, 'AppData', 'Local');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-shot-')));
process.env.RAUHA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-shot-data-'));
// 스킬 카드를 보려고 짧은 이름·긴 이름·긴 설명 스킬을 심는다
for (const [name, desc] of [
  ['release-notes', 'Write release notes from the merged pull requests since the last tag.'],
  ['a-really-long-skill-folder-name-that-should-not-break-the-card', 'Checks layout. '.repeat(18)],
  ['db', ''],
]) {
  const dir = path.join(fakeHome, '.claude', 'skills', name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${desc}\n---\n\nbody\n`);
}
fs.mkdirSync(path.join(fakeHome, '.rauha', 'desktop'), { recursive: true });
BrowserWindow.prototype.show = function () {};
BrowserWindow.prototype.showInactive = function () {};

const args = process.argv.slice(2).filter((a) => a !== '.' && !a.startsWith('-'));
const outDir = args[0] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'rauha-shots-'));
fs.mkdirSync(outDir, { recursive: true });
const SCENES = (args[1] ?? 'ext-connectors,ext-mcp,ext-plugins,ext-skills,ext-marketplaces').split(',');
const WIDTHS = (args[2] ?? '1300,760').split(',').map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LABEL = { 'ext-connectors': 'Connectors', 'ext-mcp': 'MCP servers', 'ext-plugins': 'Plugins', 'ext-skills': 'Skills', 'ext-marketplaces': 'Marketplaces' };

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', () => void run(win));
});

async function run(win) {
  const wc = win.webContents;
  wc.setBackgroundThrottling(false);
  const ev = (js) => wc.executeJavaScript(js);
  try {
    await sleep(2500);
    // 첫 실행 대화상자를 닫는다
    for (let i = 0; i < 6 && (await ev(`!!document.querySelector('.veil .dialog')`)); i++) {
      await ev(`document.querySelector('.veil .dialog .btn.primary')?.click()`);
      await sleep(800);
    }
    await ev(`window.rauha.updateSettings({ firstRunDone: true, folderApproved: true })`);
    await ev(`document.querySelectorAll('.veil').forEach((n) => n.remove())`);
    for (const scene of SCENES) {
      for (const width of WIDTHS) {
        win.setContentSize(width, 800);
        await sleep(600);
        const tab = scene.startsWith('ext-') ? 'Extensions' : scene === 'settings' ? 'Settings' : scene;
        await ev(`[...document.querySelectorAll('#tabs button')].find((b) => b.textContent.trim() === ${JSON.stringify(tab)} || b.title === ${JSON.stringify(tab)} || b.getAttribute('aria-label') === ${JSON.stringify(tab)})?.click()`);
        await sleep(1500);
        if (LABEL[scene]) {
          await ev(`[...document.querySelectorAll('.ext-nav-item')].find((b) => b.textContent.includes(${JSON.stringify(LABEL[scene])}))?.click()`);
          await sleep(1200);
        }
        // SHOT_EVAL=식: 찍기 전에 화면에서 돌려 결과를 글로 남긴다(누르고 나서의 상태 확인용)
        if (process.env.SHOT_EVAL) console.log('EVAL', scene, width, JSON.stringify(await ev(process.env.SHOT_EVAL)));
        fs.writeFileSync(path.join(outDir, `${scene}-${width}.png`), (await wc.capturePage()).toPNG());
      }
    }
    console.log('SHOTS', outDir);
  } catch (e) {
    console.error(e);
  }
  app.quit();
}

require(path.join(__dirname, '..', 'dist', 'main.cjs'));
