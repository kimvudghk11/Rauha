import { BrowserWindow, type IpcMainEvent, screen } from 'electron';
import { ASK_IPC, type AskView } from '../../shared/ask-ipc.js';

const WIDTH = 640;
/** 처음 높이(입력칸 + 썸네일). 답이 오면 화면이 높이를 알려 늘린다 */
const MIN_HEIGHT = 150;
const TOP_GAP = 80;

/**
 * 어느 앱 위에서든 뜨는 작은 질문 창. 커서가 있는 모니터 위쪽 가운데에 열리고, 포커스를 잃거나 Esc 면 숨는다(일은 계속 돈다).
 * 화면 공유에서 숨기기(setContentProtection)는 쓰지 않는다.
 */
export class AskPanel {
  private window: BrowserWindow | null = null;
  private last: AskView | null = null;

  constructor(private readonly deps: { readonly preload: string; readonly page: string }) {}

  open(view: AskView): void {
    const w = this.ensure();
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    w.setBounds({ x: Math.round(area.x + (area.width - WIDTH) / 2), y: area.y + TOP_GAP, width: WIDTH, height: MIN_HEIGHT });
    this.update(view);
    w.show();
    w.focus();
  }

  update(view: AskView): void {
    this.last = view;
    const w = this.window;
    if (w !== null && !w.isDestroyed() && !w.webContents.isLoading()) w.webContents.send(ASK_IPC.view, view);
  }

  /** 화면이 알려 준 내용 높이에 맞추되 모니터 높이의 60%(+입력칸)를 넘지 않는다 */
  fit(contentHeight: number): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || !Number.isFinite(contentHeight)) return;
    const area = screen.getDisplayMatching(w.getBounds()).workArea;
    const height = Math.max(MIN_HEIGHT, Math.min(Math.round(contentHeight), Math.round(area.height * 0.6) + MIN_HEIGHT));
    const b = w.getBounds();
    if (b.height !== height) w.setBounds({ ...b, height });
  }

  hide(): void {
    if (this.window !== null && !this.window.isDestroyed() && this.window.isVisible()) this.window.hide();
  }

  /** IPC 를 보낸 쪽이 이 창(최상위 프레임, ask.html)인지 */
  isSender(event: unknown): boolean {
    const e = event as IpcMainEvent;
    const w = this.window;
    const url = e.senderFrame?.url ?? '';
    return w !== null && !w.isDestroyed() && e.sender === w.webContents && e.senderFrame?.parent === null && url.startsWith('file:') && url.includes('/ask.html');
  }

  /** 확인용 실행: 질문 창 그림을 PNG 로 */
  async snapshot(): Promise<Buffer | null> {
    const w = this.window;
    return w === null || w.isDestroyed() ? null : (await w.webContents.capturePage()).toPNG();
  }

  private ensure(): BrowserWindow {
    if (this.window !== null && !this.window.isDestroyed()) return this.window;
    const w = new BrowserWindow({
      width: WIDTH,
      height: MIN_HEIGHT,
      frame: false,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      backgroundColor: '#1e1e1e',
      webPreferences: { preload: this.deps.preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    w.setAlwaysOnTop(true, 'floating');
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (event) => event.preventDefault());
    w.on('blur', () => this.hide());
    w.webContents.on('did-finish-load', () => {
      if (this.last !== null) w.webContents.send(ASK_IPC.view, this.last);
    });
    w.on('closed', () => (this.window = null));
    void w.loadFile(this.deps.page);
    this.window = w;
    return w;
  }
}
