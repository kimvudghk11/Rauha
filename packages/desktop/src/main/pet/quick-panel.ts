import { BrowserWindow, type IpcMainEvent, screen } from 'electron';
import { placeQuick, QUICK_IPC, type QuickSide, type QuickView } from '../../shared/quick-panel.js';

const WIDTH = 392;
const MIN_HEIGHT = 120;
/** 처음 자리를 정할 때 쓰는 키: 대화창은 크게, 나머지는 작게 */
const EXPECT = { chat: 760, other: 240 } as const;

/** 바탕화면 델피 옆에 뜨는 작은 창. 포커스를 잃거나 Esc 면 숨는다. */
export class QuickPanel {
  private window: BrowserWindow | null = null;
  private last: QuickView | null = null;
  private side: QuickSide = 'above';

  constructor(private readonly deps: { readonly preload: string; readonly page: string }) {}

  get visible(): boolean {
    return this.window !== null && !this.window.isDestroyed() && this.window.isVisible();
  }

  /** anchor: 델피 창 자리. 화면에서 자리가 있는 쪽(위·아래·왼쪽·오른쪽)에 붙여 연다 */
  open(view: QuickView, anchor: { x: number; y: number; width: number; height: number }): void {
    const w = this.ensure();
    const area = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y }).workArea;
    const height = Math.min(view.mode === 'chat' ? EXPECT.chat : EXPECT.other, Math.round(area.height * 0.8));
    const at = placeQuick(anchor, area, { width: WIDTH, height });
    this.side = at.side;
    w.setBounds({ x: at.x, y: at.y, width: WIDTH, height });
    this.update(view);
    w.show();
    w.focus();
  }

  update(view: QuickView): void {
    this.last = view;
    const w = this.window;
    if (w !== null && !w.isDestroyed() && !w.webContents.isLoading()) w.webContents.send(QUICK_IPC.view, view);
  }

  /** 내용 높이에 맞춘다. 델피 위에 떠 있으면 아래 끝(델피 쪽)을, 아니면 위 끝을 그대로 둔다. 늘 화면 안 */
  fit(contentHeight: number): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || !Number.isFinite(contentHeight)) return;
    const area = screen.getDisplayMatching(w.getBounds()).workArea;
    const height = Math.max(MIN_HEIGHT, Math.min(Math.round(contentHeight), Math.round(area.height * 0.8)));
    const b = w.getBounds();
    if (b.height === height) return;
    const want = this.side === 'above' ? b.y + b.height - height : b.y;
    const y = Math.min(Math.max(area.y, want), area.y + area.height - height);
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
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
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
