import { BrowserWindow, type IpcMainEvent, screen } from 'electron';
import { QUICK_IPC, type QuickView } from '../../shared/quick-panel.js';

const WIDTH = 360;
const MIN_HEIGHT = 120;

/** 바탕화면 델피 옆에 뜨는 작은 창. 포커스를 잃거나 Esc 면 숨는다. */
export class QuickPanel {
  private window: BrowserWindow | null = null;
  private last: QuickView | null = null;

  constructor(private readonly deps: { readonly preload: string; readonly page: string }) {}

  get visible(): boolean {
    return this.window !== null && !this.window.isDestroyed() && this.window.isVisible();
  }

  /** anchor: 델피 창 자리. 그 위(자리가 없으면 아래)에 붙여 연다 */
  open(view: QuickView, anchor: { x: number; y: number; width: number; height: number }): void {
    const w = this.ensure();
    const area = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y }).workArea;
    const x = Math.min(Math.max(area.x, Math.round(anchor.x + anchor.width / 2 - WIDTH / 2)), area.x + area.width - WIDTH);
    const above = anchor.y - MIN_HEIGHT;
    w.setBounds({ x, y: above >= area.y ? above : anchor.y + anchor.height, width: WIDTH, height: MIN_HEIGHT });
    this.update(view);
    w.show();
    w.focus();
  }

  update(view: QuickView): void {
    this.last = view;
    const w = this.window;
    if (w !== null && !w.isDestroyed() && !w.webContents.isLoading()) w.webContents.send(QUICK_IPC.view, view);
  }

  /** 내용 높이에 맞춘다. 위로 늘리면 아래 끝(델피 쪽)을 그대로 둔다 */
  fit(contentHeight: number): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || !Number.isFinite(contentHeight)) return;
    const area = screen.getDisplayMatching(w.getBounds()).workArea;
    const height = Math.max(MIN_HEIGHT, Math.min(Math.round(contentHeight), Math.round(area.height * 0.7)));
    const b = w.getBounds();
    if (b.height === height) return;
    const bottom = b.y + b.height;
    const y = bottom - height >= area.y ? bottom - height : b.y;
    w.setBounds({ ...b, y, height });
  }

  hide(): void {
    if (this.visible) this.window!.hide();
  }

  /** IPC 를 보낸 쪽이 이 창(최상위 프레임, quick.html)인지 */
  isSender(event: unknown): boolean {
    const e = event as IpcMainEvent;
    const w = this.window;
    const url = e.senderFrame?.url ?? '';
    return w !== null && !w.isDestroyed() && e.sender === w.webContents && e.senderFrame?.parent === null && url.startsWith('file:') && url.includes('/quick.html');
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
      if (this.last !== null) w.webContents.send(QUICK_IPC.view, this.last);
    });
    w.on('closed', () => (this.window = null));
    void w.loadFile(this.deps.page);
    this.window = w;
    return w;
  }
}
