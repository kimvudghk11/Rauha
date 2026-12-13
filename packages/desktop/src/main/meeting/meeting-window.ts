/**
 * 회의 창 두 가지(같은 meeting.html):
 * - 알약: 받아쓰는 동안 화면 위쪽 가운데에 늘 떠 있다(숨기거나 닫을 수 없음). 이 창이 마이크와 컴퓨터 소리를 받는다.
 * - 붙여넣기: 회의 앱이 만든 기록을 붙여 넣는 작은 창.
 * 두 창은 따로 세션(partition)을 써서, 소리 권한과 컴퓨터 소리(loopback)를 이 창에만 준다.
 */
import { BrowserWindow, desktopCapturer, screen, session, type IpcMainEvent, type Session } from 'electron';
import { MEETING_IPC, type MeetingView } from '../../shared/meeting-ipc.js';

export const MEETING_PARTITION = 'meeting';
const PILL = { width: 460, height: 44 };
const PASTE = { width: 560, height: 440 };

export class MeetingWindow {
  private pill: BrowserWindow | null = null;
  private pasteWin: BrowserWindow | null = null;
  private last: MeetingView | null = null;
  private allowClose = false;

  constructor(private readonly deps: { readonly preload: string; readonly page: string; readonly recording: () => boolean; readonly listen: boolean }) {}

  /** 회의 창 세션: 알약 창이 받아쓰는 중일 때만 마이크·화면(소리) 권한을 주고, 화면 요청에는 컴퓨터 소리(loopback)를 붙인다 */
  install(): void {
    const s: Session = session.fromPartition(MEETING_PARTITION);
    const allowed = (wc: Electron.WebContents | null, permission: string): boolean =>
      wc !== null && this.pill !== null && !this.pill.isDestroyed() && wc === this.pill.webContents && this.deps.listen && this.deps.recording() && (permission === 'media' || permission === 'display-capture');
    s.setPermissionRequestHandler((wc, permission, done) => done(allowed(wc, permission)));
    s.setPermissionCheckHandler((wc, permission) => allowed(wc, permission));
    s.setDisplayMediaRequestHandler((request, callback) => {
      const pill = this.pill;
      const fromPill = pill !== null && !pill.isDestroyed() && request.frame !== null && request.frame === pill.webContents.mainFrame;
      if (!fromPill || !allowed(pill.webContents, 'display-capture')) {
        callback({});
        return;
      }
      // 화면 영상은 쓰지 않는다(받은 쪽이 곧바로 멈춘다). 컴퓨터 소리만 쓴다.
      void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(
        (sources) => (sources[0] === undefined ? callback({}) : callback({ video: sources[0], audio: 'loopback' })),
        () => callback({}),
      );
    });
  }

  openPill(): void {
    const w = this.ensurePill();
    const area = screen.getPrimaryDisplay().workArea;
    w.setBounds({ x: Math.round(area.x + (area.width - PILL.width) / 2), y: area.y + 8, ...PILL });
    w.showInactive();
  }

  closePill(): void {
    const w = this.pill;
    if (w === null || w.isDestroyed()) return;
    this.allowClose = true;
    w.close();
    this.allowClose = false;
  }

  openPaste(): void {
    if (this.pasteWin !== null && !this.pasteWin.isDestroyed()) {
      this.pasteWin.focus();
      return;
    }
    const w = this.create(PASTE, true);
    w.on('closed', () => (this.pasteWin = null));
    void w.loadFile(this.deps.page, { query: { mode: 'paste' } });
    w.once('ready-to-show', () => w.show());
    this.pasteWin = w;
  }

  closePaste(): void {
    if (this.pasteWin !== null && !this.pasteWin.isDestroyed()) this.pasteWin.close();
  }

  /** 알약에 끝내기를 부탁한다(남은 소리를 보내고 끝낸다). 알약이 없으면 false */
  requestFinish(): boolean {
    const w = this.pill;
    if (w === null || w.isDestroyed() || w.webContents.isLoading()) return false;
    w.webContents.send(MEETING_IPC.finish);
    return true;
  }

  update(view: MeetingView): void {
    this.last = view;
    const w = this.pill;
    if (w !== null && !w.isDestroyed() && !w.webContents.isLoading()) w.webContents.send(MEETING_IPC.view, view);
  }

  /** IPC 를 보낸 쪽이 회의 창(최상위 프레임, meeting.html)인지 */
  isSender(event: unknown): boolean {
    const e = event as IpcMainEvent;
    const url = e.senderFrame?.url ?? '';
    const mine = [this.pill, this.pasteWin].some((w) => w !== null && !w.isDestroyed() && e.sender === w.webContents);
    return mine && e.senderFrame?.parent === null && url.startsWith('file:') && url.includes('/meeting.html');
  }

  /** 확인용 실행: 알약 그림 */
  async snapshot(): Promise<Buffer | null> {
    const w = this.pill;
    return w === null || w.isDestroyed() ? null : (await w.webContents.capturePage()).toPNG();
  }

  private ensurePill(): BrowserWindow {
    if (this.pill !== null && !this.pill.isDestroyed()) return this.pill;
    const w = this.create(PILL, false);
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setVisibleOnAllWorkspaces(true);
    // 받아쓰는 동안은 닫을 수 없다(끝내기 버튼으로만)
    w.on('close', (event) => {
      if (!this.allowClose) event.preventDefault();
    });
    w.on('closed', () => (this.pill = null));
    w.webContents.on('did-finish-load', () => {
      if (this.last !== null) w.webContents.send(MEETING_IPC.view, this.last);
    });
    void w.loadFile(this.deps.page, { query: { mode: 'pill', listen: this.deps.listen ? '1' : '0' } });
    this.pill = w;
    return w;
  }

  private create(size: { width: number; height: number }, framed: boolean): BrowserWindow {
    const w = new BrowserWindow({
      ...size,
      frame: framed,
      title: '회의 기록 붙여넣기',
      resizable: framed,
      minimizable: framed,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: !framed,
      alwaysOnTop: !framed,
      show: false,
      // 알약은 투명 창(둥근 모서리 바깥이 비치게), 붙여넣기는 보통 창
      transparent: !framed,
      backgroundColor: framed ? '#1e1e1e' : '#00000000',
      hasShadow: framed,
      autoHideMenuBar: true,
      webPreferences: { preload: this.deps.preload, partition: MEETING_PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (event) => event.preventDefault());
    return w;
  }
}
