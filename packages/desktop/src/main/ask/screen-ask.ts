import type { IpcMain } from 'electron';
import { ASK_IPC, type AskView } from '../../shared/ask-ipc.js';
import { AskDraft, type AskJobFacts, type AskPanelState, askPanelState, type CaptureOutcome, shortcutTakenNotice } from '../../shared/screen-ask.js';

export interface ScreenAskDeps {
  register(accelerator: string, fire: () => void): boolean;
  unregister(accelerator: string): void;
  capture(): Promise<{ outcome: CaptureOutcome; jpeg: Uint8Array | null }>;
  readonly panel: { open(view: AskView): void; update(view: AskView): void; hide(): void; fit(height: number): void };
  /** 채팅과 같은 길로 일을 넣는다(jpeg 가 있으면 붙임). 못 받으면 null */
  submit(text: string, jpeg: Uint8Array | null): Promise<{ id: string } | null>;
  /** 지금 일을 못 받는 이유(작업 폴더 없음 등). 받을 수 있으면 null */
  refusal(): string | null;
  openMain(jobId: string | null): void;
  openPermission(): void;
  notify(notice: { title: string; body: string }): void;
  askedFromScreen(jobId: string): void;
}

/**
 * 화면 보고 묻기: 단축키 → 화면 한 장 → 질문 창 → 일 → 답을 그 창에.
 * 질문 하나(지금)와 바로 앞 질문 하나를 기억한다("Last answer").
 */
export class ScreenAsk {
  private registered: string | null = null;
  private warned: string | null = null;
  private draft: AskDraft = AskDraft.start({ kind: 'none' });
  private jpeg: Uint8Array | null = null;
  private current: string | null = null;
  private previous: string | null = null;
  private state: AskPanelState = { kind: 'idle' };
  /** 일 id → 물은 글(다시 열거나 앞 답으로 돌아갈 때 무엇을 물었는지 보인다). 최근 것만 */
  private readonly questions = new Map<string, string>();

  constructor(private readonly deps: ScreenAskDeps) {}

  /** 설정대로 단축키를 건다(바뀌면 앞 것을 풀고). 못 걸면 같은 단축키로는 한 번만 알린다 */
  apply(settings: { readonly enabled: boolean; readonly shortcut: string }): void {
    if (this.registered !== null) this.deps.unregister(this.registered);
    this.registered = null;
    if (!settings.enabled) return;
    if (this.deps.register(settings.shortcut, () => void this.trigger())) {
      this.registered = settings.shortcut;
      return;
    }
    if (this.warned !== settings.shortcut) this.deps.notify(shortcutTakenNotice(settings.shortcut));
    this.warned = settings.shortcut;
  }

  /** 단축키: 먼저 찍고(질문 창이 사진에 안 들어가게) 빈 질문 창을 연다 */
  async trigger(): Promise<void> {
    // 앞 질문 창이 떠 있으면 먼저 숨기고 한 박자 기다린다(질문 창이 사진에 찍히지 않게)
    this.deps.panel.hide();
    await new Promise((r) => setTimeout(r, 80));
    const shot = await this.deps.capture();
    this.draft = AskDraft.start(shot.outcome);
    this.jpeg = shot.jpeg;
    if (this.current !== null) this.previous = this.current;
    this.current = null;
    const reason = this.deps.refusal();
    this.state = reason === null ? { kind: 'idle' } : { kind: 'refused', reason };
    this.deps.panel.open(this.view(true));
  }

  /** 델피를 눌렀을 때: 그 질문의 답으로 질문 창을 다시 연다 */
  reopen(jobId: string, facts: AskJobFacts | null): void {
    if (jobId !== this.current) {
      if (this.current !== null) this.previous = this.current;
      this.current = jobId;
      this.draft = AskDraft.start({ kind: 'none' });
    }
    this.state = askPanelState(facts);
    this.deps.panel.open(this.view(false));
  }

  /** 판이 바뀌었다: 지금 질문의 상태가 달라졌으면 다시 그린다 */
  boardChanged(find: (jobId: string) => AskJobFacts | null): void {
    if (this.current === null) return;
    const next = askPanelState(find(this.current));
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next;
    this.deps.panel.update(this.view(false));
  }

  register(ipc: IpcMain): void {
    // 통로마다 따로 건다(preload ↔ main 채널 짝 소스 검사가 읽을 수 있게)
    ipc.on(ASK_IPC.submit, (_e, ...args: unknown[]) => void this.handle(ASK_IPC.submit, ...args));
    ipc.on(ASK_IPC.hide, () => void this.handle(ASK_IPC.hide));
    ipc.on(ASK_IPC.openMain, () => void this.handle(ASK_IPC.openMain));
    ipc.on(ASK_IPC.openPermission, () => void this.handle(ASK_IPC.openPermission));
    ipc.on(ASK_IPC.lastAnswer, () => void this.handle(ASK_IPC.lastAnswer));
    ipc.on(ASK_IPC.fit, (_e, ...args: unknown[]) => void this.handle(ASK_IPC.fit, ...args));
  }

  /** 질문 창에서 온 것 하나를 처리한다(IPC 가 쓰고, 테스트가 바로 부른다) */
  async handle(channel: string, ...args: unknown[]): Promise<void> {
    if (channel === ASK_IPC.submit) return this.submit(typeof args[0] === 'string' ? args[0] : '', args[1] === true);
    if (channel === ASK_IPC.hide) return this.deps.panel.hide();
    if (channel === ASK_IPC.openMain) {
      this.deps.openMain(this.current);
      return this.deps.panel.hide();
    }
    if (channel === ASK_IPC.openPermission) return this.deps.openPermission();
    if (channel === ASK_IPC.fit) return typeof args[0] === 'number' ? this.deps.panel.fit(args[0]) : undefined;
    if (channel === ASK_IPC.lastAnswer && this.previous !== null) {
      this.current = this.previous;
      this.previous = null;
      this.state = { kind: 'working', line: null };
      this.deps.panel.update(this.view(false));
    }
  }

  private async submit(text: string, withShot: boolean): Promise<void> {
    const question = text.trim();
    if (question === '' || this.current !== null) return;
    const reason = this.deps.refusal();
    if (reason !== null) {
      this.state = { kind: 'refused', reason };
      return this.deps.panel.update(this.view(false));
    }
    if (!withShot) this.draft = this.draft.withoutShot();
    const job = await this.deps.submit(question, this.draft.sendsShot ? this.jpeg : null);
    if (job === null) {
      this.state = { kind: 'refused', reason: 'rauha could not take the question right now.' };
      return this.deps.panel.update(this.view(false));
    }
    this.current = job.id;
    this.questions.set(job.id, question);
    for (const id of this.questions.keys()) if (this.questions.size > 20) this.questions.delete(id);
    this.deps.askedFromScreen(job.id);
    this.state = { kind: 'working', line: null };
    this.deps.panel.update(this.view(false));
  }

  private view(fresh: boolean): AskView {
    return { capture: this.draft.capture.kind === 'ok' && !this.draft.sendsShot ? { kind: 'none' } : this.draft.capture, state: this.state, hasLast: this.previous !== null, fresh, question: this.current === null ? null : (this.questions.get(this.current) ?? null) };
  }
}
