import { BrowserWindow, type IpcMainEvent, screen } from 'electron';
import { clampQuickSize, keepsQuickOpen, placeQuick, QUICK_COMPACT_WIDTH, QUICK_IPC, type QuickSide, type QuickView } from '../../shared/quick-panel.js';

const WIDTH = 392;
const MIN_HEIGHT = 120;
/** 처음 자리를 정할 때 쓰는 키: 대화창은 크게, 나머지는 작게 */
const EXPECT = { chat: 760, other: 240 } as const;

/** 바탕화면 델피 옆에 뜨는 작은 창. 포커스를 잃거나 Esc 면 숨는다(대화창을 고정해 둔 동안은 ✕ 로만 닫힌다). */
export class QuickPanel {
  private window: BrowserWindow | null = null;
  private last: QuickView | null = null;
  private side: QuickSide = 'above';
  /** 대화창 고정(앱을 끄면 풀린다) */
  private pinned = false;
  /** 대화창을 작은 창으로 접어 둠(앱을 끄면 풀린다). 접은 동안은 고정처럼 안 닫힌다 */
  private collapsed = false;

  /** 내가 끌어 정한 대화창 크기(없으면 내용에 맞춘다) */
  private chosen: { width: number; height: number } | null;

  constructor(private readonly deps: { readonly preload: string; readonly page: string; readonly size: { width: number; height: number } | null; readonly onSize: (size: { width: number; height: number } | null) => void }) {
    this.chosen = deps.size;
  }

  get visible(): boolean {
    return this.window !== null && !this.window.isDestroyed() && this.window.isVisible();
  }

  /** anchor: 델피 창 자리. 화면에서 자리가 있는 쪽(위·아래·왼쪽·오른쪽)에 붙여 연다 */
  open(view: QuickView, anchor: { x: number; y: number; width: number; height: number }): void {
    const w = this.ensure();
    const area = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y }).workArea;
    const compact = view.mode === 'chat' && this.collapsed;
    const mine = view.mode === 'chat' && !compact && this.chosen !== null ? clampQuickSize(this.chosen.width, this.chosen.height, area) : null;
    const width = compact ? QUICK_COMPACT_WIDTH : (mine?.width ?? WIDTH);
    const height = mine?.height ?? Math.min(view.mode === 'chat' && !compact ? EXPECT.chat : EXPECT.other, Math.round(area.height * 0.8));
    const at = placeQuick(anchor, area, { width, height });
    this.side = at.side;
    w.setBounds({ x: at.x, y: at.y, width, height });
    this.update(view);
    w.show();
    w.focus();
  }

  update(view: QuickView): void {
    this.last = { ...view, side: this.side, sized: this.chosen !== null, pinned: this.pinned, collapsed: this.collapsed };
    const w = this.window;
    if (w !== null && !w.isDestroyed() && !w.webContents.isLoading()) w.webContents.send(QUICK_IPC.view, this.last);
  }

  /** 내용 높이에 맞춘다. 델피 위에 떠 있으면 아래 끝(델피 쪽)을, 아니면 위 끝을 그대로 둔다. 늘 화면 안 */
  fit(contentHeight: number): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || !Number.isFinite(contentHeight)) return;
    if (this.last?.mode === 'chat' && this.chosen !== null && !this.collapsed) return;
    const area = screen.getDisplayMatching(w.getBounds()).workArea;
    const height = Math.max(MIN_HEIGHT, Math.min(Math.round(contentHeight), Math.round(area.height * 0.8)));
    const b = w.getBounds();
    if (b.height === height) return;
    const want = this.side === 'above' ? b.y + b.height - height : b.y;
    const y = Math.min(Math.max(area.y, want), area.y + area.height - height);
    w.setBounds({ ...b, y, height });
  }

  /** 대화창 크기를 직접 정한다(0 이면 자동 크기로). 델피 쪽 끝은 그대로 두고 반대쪽으로 늘어난다. 늘 화면 안 */
  resize(width: unknown, height: unknown): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || this.last?.mode !== 'chat' || this.collapsed) return;
    const area = screen.getDisplayMatching(w.getBounds()).workArea;
    const size = clampQuickSize(width, height, { width: area.width, height: area.height });
    this.chosen = size;
    this.deps.onSize(size);
    if (size === null) {
      this.update(this.last);
      return;
    }
    const b = w.getBounds();
    const want = this.side === 'above' ? b.y + b.height - size.height : b.y;
    const x = Math.min(Math.max(area.x, b.x), area.x + area.width - size.width);
    const y = Math.min(Math.max(area.y, want), area.y + area.height - size.height);
    w.setBounds({ x, y, ...size });
  }

  pin(on: unknown): void {
    this.pinned = on === true;
    if (this.last !== null) this.update(this.last);
  }

  /** 대화창을 작은 창으로 접거나 펼친다. 델피 쪽 끝은 그대로 두고, 펼치면 내가 정한 크기(없으면 자동 크기)로 돌아간다 */
  collapse(on: unknown): void {
    const next = on === true;
    if (next === this.collapsed) return;
    this.collapsed = next;
    const w = this.window;
    if (w !== null && !w.isDestroyed() && this.last?.mode === 'chat') {
      const b = w.getBounds();
      const area = screen.getDisplayMatching(b).workArea;
      const mine = !next && this.chosen !== null ? clampQuickSize(this.chosen.width, this.chosen.height, area) : null;
      const width = next ? QUICK_COMPACT_WIDTH : (mine?.width ?? WIDTH);
      const height = mine?.height ?? Math.min(b.height, Math.round(area.height * 0.8));
      const want = this.side === 'above' ? b.y + b.height - height : b.y;
      const x = Math.min(Math.max(area.x, b.x), area.x + area.width - width);
      const y = Math.min(Math.max(area.y, want), area.y + area.height - height);
      w.setBounds({ x, y, width, height });
    }
    if (this.last !== null) this.update(this.last);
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
    w.on('blur', () => {
      if (!keepsQuickOpen(this.pinned, this.last?.mode, this.collapsed)) this.hide();
    });
    w.webContents.on('did-finish-load', () => {
      if (this.last !== null) w.webContents.send(QUICK_IPC.view, this.last);
    });
    w.on('closed', () => (this.window = null));
    void w.loadFile(this.deps.page);
    this.window = w;
    return w;
  }
}
