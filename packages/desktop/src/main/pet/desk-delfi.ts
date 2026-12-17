import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app, BrowserWindow, Menu, screen, type MenuItemConstructorOptions, type IpcMain, type IpcMainEvent, type WebContents } from 'electron';
import { DeskPet, handsOver, INTRO_MS, lookAt, windowCoord } from '../../shared/desk-pet.js';
import { passesMouseThrough } from '../../shared/pet-drag.js';
import { PET_IPC, type MicState, type PetView } from '../../shared/desk-pet-ipc.js';
import type { QuickMode } from '../../shared/quick-panel.js';
import { Ear } from '../../shared/voice/ear.js';
import { mfcc } from '../../shared/voice/mfcc.js';
import { SpokenText } from '../../shared/voice/spoken.js';
import { WAKE_SAMPLES_NEEDED, WakeTemplates, WakeTemplatesDto } from '../../shared/voice/wake-match.js';
import { LocalTranscriber } from '../voice/local-transcriber.js';

/** 창 크기: 아래쪽에 캐릭터, 위쪽에 말풍선 */
const SIZE = { width: 240, height: 200 } as const;
const TICK_MS = 50;
/** 받을 수 있는 가장 긴 말(16kHz 로 20초) */
const MAX_SAMPLES = 16000 * 20;
/** 한꺼번에 처리 중인 소리 덩어리 상한(렌더러가 쏟아내도 메인이 막히지 않게) */
const MAX_IN_FLIGHT = 3;
/** 음성으로 들은 일은 이 시간 안에 델피를 눌러야 맡긴다 */
const CONFIRM_MS = 8000;

export interface DeskDelfiDeps {
  readonly preload: string;
  readonly page: string;
  readonly dataDir: string;
  readonly modelDir: string;
  /** 팀에 일을 맡긴다. 못 맡기면 null */
  submit(text: string): { readonly id: string } | null;
  /** rauha 창 열기(작업이 있으면 그 작업으로) */
  openMain(jobId: string | null): void;
  /** 화면 질문의 답으로 질문 창 다시 열기(화면 보고 묻기가 없으면 없음) */
  openAsk?(jobId: string): void;
  /** 빠른 창(허락·이어 묻기·할 일·메모)을 델피 옆에 연다. 보일 것이 없어 열지 않았으면 false */
  openQuick?(mode: QuickMode, anchor: { x: number; y: number; width: number; height: number }): boolean;
  /** 오른쪽 클릭의 "탭 바로가기" 하위 메뉴 */
  toolItems?(): Promise<MenuItemConstructorOptions[]>;
  /** 오른쪽 클릭 메뉴에 넣을 회의 항목(회의 비서가 없으면 빈 목록) */
  meetingItems?(): MenuItemConstructorOptions[];
  log(text: string): void;
  /** 돌아다닐 화면(작업표시줄을 뺀 영역). 평소엔 주 모니터 */
  area(): { x: number; y: number; width: number; height: number };
  /** 그 점이 있는 모니터의 작업 영역(끌어서 다른 모니터로 옮길 때, 모니터가 바뀔 때) */
  areaAt(point: { x: number; y: number }): { x: number; y: number; width: number; height: number };
  /** 주어진 영역 다음 모니터의 작업 영역(모니터가 하나면 그대로) */
  nextArea(current: { x: number; y: number; width: number; height: number }): { x: number; y: number; width: number; height: number };
  /** 지금 캐릭터 테마와 바탕화면에 세울 역할(설정에서 읽는다) */
  look(): { readonly characterSet: string; readonly role: string };
  /** 보이기·마이크 설정이 바뀌었을 때(알림 영역 메뉴 다시 그리기) */
  changed(): void;
}

interface Prefs {
  readonly visible: boolean;
  readonly mic: boolean;
}

/**
 * 바탕화면을 돌아다니는 델피(카페 지배인 모습). 부르면("델피~") 멈춰서 듣고, 말한 것을 팀에 맡기고, 일하는 동안은 일 모드.
 * 창 옮기기·마이크 소리 처리·받아쓰기를 잇기만 하고, 규칙은 DeskPet·Ear·WakeTemplates·SpokenText 에 있다.
 */
export class DeskDelfi {
  private window: BrowserWindow | null = null;
  private pet: DeskPet | null = null;
  private timer: NodeJS.Timeout | null = null;
  private ear = Ear.idle();
  private templates: WakeTemplates;
  private prefs: Prefs;
  private thinkingCount = 0;
  private inFlight = 0;
  /** 음성으로 들었지만 아직 맡기지 않은 일(델피를 누르면 맡긴다) */
  private pending: { readonly task: string; readonly until: number } | null = null;
  /** 회의 받아쓰는 동안은 "델피~" 듣기를 멈춘다(마이크를 두 곳이 잡지 않게, 회의 말에 끼어들지 않게) */
  private meetingBusy = false;
  private lastView = '';
  private shownAt = 0;
  private introOver = false;
  /** 끌고 있는 동안: 커서와 창 왼쪽 위의 차이 */
  private grab: { readonly dx: number; readonly dy: number } | null = null;
  private lastJob: string | null = null;
  /** 마지막 일이 질문 창(화면 보고 묻기)에서 온 것인지: 끝나면 "답 나왔어요", 누르면 질문 창 */
  private lastFromScreen = false;
  private readonly transcriber: LocalTranscriber;
  private readonly prefsFile: string;
  private readonly voiceFile: string;

  constructor(private readonly deps: DeskDelfiDeps) {
    this.prefsFile = join(deps.dataDir, 'desk-delfi.json');
    this.voiceFile = join(deps.dataDir, 'delfi-voice.json');
    this.prefs = readPrefs(this.prefsFile);
    this.templates = WakeTemplatesDto.from(readJson(this.voiceFile)).toEntity();
    this.transcriber = new LocalTranscriber(deps.modelDir, (state, detail) => {
      if (state === 'failed') {
        deps.log(`받아쓰기 모델을 못 올림: ${detail ?? ''}`);
        this.say('받아쓰기 준비에 실패했어요. 인터넷 연결을 확인해 주세요.', 6000);
      }
      if (state === 'ready' && this.prefs.mic) this.say('이제 들을 수 있어요!', 3000);
      this.push();
    });
  }

  get visible(): boolean {
    return this.prefs.visible;
  }

  get micOn(): boolean {
    return this.prefs.mic;
  }

  /** IPC 를 보낸 쪽이 이 창(최상위 프레임)인지 */
  isSender(event: unknown): boolean {
    const e = event as IpcMainEvent;
    const w = this.window;
    return w !== null && !w.isDestroyed() && e.sender === w.webContents && e.senderFrame?.parent === null && (e.senderFrame?.url ?? '').startsWith('file:') && (e.senderFrame?.url ?? '').split(/[?#]/)[0]!.endsWith('/pet.html');
  }

  /** 이 창에서 오는 소리(마이크)만 허락한다. 그 밖의 권한·다른 창은 모두 거절 */
  allowsMedia(contents: WebContents, permission: string, mediaTypes: readonly string[] | undefined): boolean {
    const w = this.window;
    if (w === null || w.isDestroyed() || contents !== w.webContents || permission !== 'media' || !this.listening) return false;
    return mediaTypes === undefined || mediaTypes.every((t) => t === 'audio');
  }

  register(ipc: IpcMain): void {
    ipc.on(PET_IPC.segment, (_e, samples: unknown) => {
      if (!(samples instanceof Float32Array) || samples.length === 0 || samples.length > MAX_SAMPLES || this.inFlight >= MAX_IN_FLIGHT) return;
      this.inFlight += 1;
      void this.onSegment(samples)
        .catch((error: unknown) => {
          this.deps.log(`음성 처리 실패: ${error instanceof Error ? error.message : String(error)}`);
          this.push();
        })
        .finally(() => {
          this.inFlight -= 1;
        });
    });
    ipc.on(PET_IPC.hover, (_e, on: unknown) => this.window?.setIgnoreMouseEvents(passesMouseThrough(on === true, this.grab !== null), { forward: true }));
    ipc.on(PET_IPC.click, () => {
      if (this.submitPending()) return;
      // 화면 보고 물은 일의 답이 나왔으면 질문 창을 다시 연다(그 밖에는 빠른 창: 허락·지금 일·한도)
      if (this.lastFromScreen && this.lastJob !== null && this.deps.openAsk !== undefined && this.pet?.mode !== 'work') this.deps.openAsk(this.lastJob);
      else if (!this.quick('home')) this.deps.openMain(this.lastJob);
    });
    ipc.on(PET_IPC.menu, () => {
      if (!this.quick('chat')) void this.showMenu();
    });
    ipc.on(PET_IPC.dragStart, () => this.startDrag());
    ipc.on(PET_IPC.dragEnd, () => this.endDrag());
    ipc.on(PET_IPC.micFailed, (_e, reason: unknown) => {
      this.deps.log(`마이크를 못 엶: ${String(reason).slice(0, 300)}`);
      this.setPrefs({ ...this.prefs, mic: false });
      this.say('마이크를 열지 못했어요. Windows 설정 > 개인 정보 > 마이크를 확인해 주세요.', 7000);
    });
  }

  /** 앱이 켜질 때: 보이기로 해 둔 경우에만 띄운다 */
  start(): void {
    if (this.prefs.visible) this.show();
  }

  show(): void {
    this.setPrefs({ ...this.prefs, visible: true });
    if (this.window !== null && !this.window.isDestroyed()) return;
    const area = this.deps.area();
    this.pet = DeskPet.enter(area, SIZE, Date.now());
    this.shownAt = Date.now();
    this.pet = this.pet.say('안녕하세요! 델피예요.', this.shownAt, 3500);
    this.introOver = false;
    const w = new BrowserWindow({
      ...SIZE,
      x: Math.round(this.pet.pos.x),
      y: Math.round(this.pet.pos.y),
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      focusable: false,
      alwaysOnTop: true,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: { preload: this.deps.preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    w.setAlwaysOnTop(true, 'floating');
    w.setIgnoreMouseEvents(true, { forward: true });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (event) => event.preventDefault());
    w.once('ready-to-show', () => {
      w.showInactive();
      this.push(true);
    });
    w.on('closed', () => {
      this.window = null;
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      this.watchDisplays(false);
    });
    void w.loadFile(this.deps.page);
    this.window = w;
    this.watchDisplays(true);
    this.timer = setInterval(() => this.tick(), TICK_MS);
    if (this.prefs.mic) void this.transcriber.warm();
  }

  hide(): void {
    this.setPrefs({ ...this.prefs, visible: false });
    this.watchDisplays(false);
    this.window?.destroy();
    this.window = null;
  }

  setMic(on: boolean): void {
    this.setPrefs({ ...this.prefs, mic: on });
    if (on) {
      if (!this.prefs.visible) this.show();
      void this.transcriber.warm();
      this.say(this.templates.ready ? '"델피~" 하고 부르면 대답할게요.' : '듣고 있어요. 오른쪽 클릭 > "내 목소리로 이름 알려 주기"를 하면 더 잘 알아들어요.', 6000);
    } else {
      this.ear = this.ear.done();
      this.say('마이크를 껐어요.', 3000);
    }
    this.push();
  }

  /** 맡은 일들의 상태(보드가 바뀔 때마다). 일이 하나라도 남아 있으면 일 모드, 다 끝나면 기뻐한다 */
  observe(jobs: readonly { readonly id: string; readonly over: boolean; readonly done: boolean }[]): void {
    if (this.pet === null) return;
    const now = Date.now();
    const busy = jobs.some((j) => !j.over);
    const wasWorking = this.pet.mode === 'work';
    this.pet = busy ? this.pet.working(now) : this.pet.allDone(now);
    if (wasWorking && !busy) {
      const last = jobs.find((j) => j.id === this.lastJob);
      const stopped = last !== undefined && !last.done;
      this.say(stopped ? '일이 멈췄어요. 저를 눌러서 확인해 주세요.' : this.lastFromScreen ? '답 나왔어요! 저를 누르면 다시 보여 드릴게요.' : '다 했어요! 저를 누르면 결과를 보여 드릴게요.', 6000);
    }
    this.push();
  }

  /** 질문 창(화면 보고 묻기)에서 일을 맡겼다: 일 모드로, 말풍선은 띄우지 않는다(질문 창이 이미 보인다) */
  /** 회의 받아쓰기 시작·끝: 그동안 "델피~" 듣기를 쉰다 */
  pauseForMeeting(on: boolean): void {
    if (this.meetingBusy === on) return;
    this.meetingBusy = on;
    this.push(true);
    this.deps.changed();
  }

  /** 회의 비서가 알릴 말(정리 끝·실패) */
  tell(text: string): void {
    this.say(text, 9000);
  }

  askedFromScreen(jobId: string): void {
    this.lastJob = jobId;
    this.lastFromScreen = true;
    if (this.pet === null) return;
    this.pet = this.pet.working(Date.now());
    this.push();
  }

  /** 확인용 실행: 마이크로 들은 것처럼 소리 한 덩어리를 넣는다(받아쓰기가 끝날 때까지 기다린다) */
  async feed(samples: Float32Array): Promise<void> {
    // 진짜 마이크는 열지 않는다(방 소리가 섞이지 않게)
    await this.onSegment(samples, true);
  }

  /** 확인용 실행: 마이크 없이 이름 녹음을 시작한다(그다음 feed 로 녹음을 넣는다) */
  beginTrainingForTest(): void {
    this.templates = this.templates.reset();
    this.ear = this.ear.train();
  }

  /** 확인용 실행: 델피 창 안쪽만 그림 파일로 남긴다(바탕화면의 다른 창은 찍지 않는다) */
  async snapshot(file: string): Promise<void> {
    const w = this.window;
    if (w === null || w.isDestroyed()) return;
    const image = await w.webContents.capturePage();
    writeFileSync(file, image.toPNG());
    this.deps.log(`모습 ${this.pet?.mode ?? '-'} 창 ${JSON.stringify(w.getPosition())} 계산 ${JSON.stringify(this.pet?.pos)} 목적지 ${JSON.stringify(this.pet?.target)} 영역 ${JSON.stringify(this.pet?.area)} 말풍선 ${this.pet?.bubble(Date.now()) ?? '-'}`);
  }

  /** 모니터 크기·구성이 바뀔 때 델피를 화면 안으로 되돌리는 구독(두 번 붙지 않게 먼저 뗀다) */
  private watchDisplays(on: boolean): void {
    screen.off('display-metrics-changed', this.onDisplay);
    screen.off('display-added', this.onDisplay);
    screen.off('display-removed', this.onDisplay);
    if (!on) return;
    screen.on('display-metrics-changed', this.onDisplay);
    screen.on('display-added', this.onDisplay);
    screen.on('display-removed', this.onDisplay);
  }

  private readonly onDisplay = (): void => {
    if (this.pet === null) return;
    const { pos, size } = this.pet;
    this.pet = this.pet.within(this.deps.areaAt({ x: pos.x + size.width / 2, y: pos.y + size.height / 2 }));
  };

  /** 다음 모니터로 보낸다 */
  sendToNextDisplay(): void {
    if (this.pet === null) return;
    this.pet = this.pet.sentTo(this.deps.nextArea(this.pet.area), Date.now());
    this.push(true);
  }

  /** 설정에서 테마나 바탕화면 캐릭터가 바뀌었을 때 */
  refreshLook(): void {
    this.push();
  }

  private startDrag(): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || this.pet === null) return;
    const cursor = screen.getCursorScreenPoint();
    this.grab = { dx: cursor.x - this.pet.pos.x, dy: cursor.y - this.pet.pos.y };
    this.pet = this.pet.grab(Date.now());
    w.setIgnoreMouseEvents(false);
    this.push();
  }

  private endDrag(): void {
    this.grab = null;
    if (this.pet !== null) this.pet = this.pet.drop(Date.now());
    this.push();
  }

  private tick(): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || this.pet === null) return;
    try {
      const before = this.pet.pos;
      if (this.grab !== null) {
        const cursor = screen.getCursorScreenPoint();
        this.pet = this.pet.moveTo({ x: cursor.x - this.grab.dx, y: cursor.y - this.grab.dy }, Date.now(), this.deps.areaAt(cursor));
      }
      this.pet = this.pet.step(Date.now(), Math.random);
      if (this.pet.mode !== 'held') this.grab = null;
      const x = windowCoord(this.pet.pos.x);
      const y = windowCoord(this.pet.pos.y);
      if (x !== windowCoord(before.x) || y !== windowCoord(before.y)) w.setPosition(x, y);
      this.push();
    } catch (error) {
      // 한 번 틀려도 오류 창이 뜨지 않게 하고, 다음 tick 에서 다시 한다
      this.deps.log(`델피 움직이기 실패: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async onSegment(samples: Float32Array, test = false): Promise<void> {
    if ((!this.listening && !test) || this.pet === null) return;
    const now = Date.now();
    const ms = (samples.length / 16000) * 1000;
    const print = mfcc(samples);
    const match = this.templates.ready ? this.templates.match(print) : null;
    const action = this.ear.hear(now, match, ms);
    if (match !== null && action !== 'ignore') this.deps.log(`호출어 비교: ${action} 점수 ${match.score.toFixed(2)}`);
    switch (action) {
      case 'ignore':
        return;
      case 'sample':
        return this.addSample(print);
      case 'wake':
        return this.wake();
      case 'wake-with-command': {
        const cut = Math.min(samples.length, Math.round(((match?.endMs ?? 0) / 1000) * 16000));
        this.wake(false);
        return this.command(await this.listen(samples.subarray(cut)));
      }
      case 'confirm': {
        // 이름인지 애매한 말은 받아쓰기가 한가할 때만 확인한다(대기줄이 쌓여 늦어지지 않게)
        if (this.transcriber.busy) return;
        const heard = SpokenText.of(await this.listen(samples)).afterName();
        if (!heard.called) return;
        if (heard.rest === '' || SpokenText.of(heard.rest).isEmpty) return this.wake();
        this.wake(false);
        return this.command(heard.rest);
      }
      case 'command':
        return this.command(await this.listen(samples));
    }
  }

  private wake(answer = true): void {
    if (this.pet === null) return;
    const now = Date.now();
    this.ear = this.ear.awaitCommand(now);
    this.pet = this.pet.call(now);
    if (answer) this.say('네? 말씀하세요.', 8000);
    this.push();
  }

  private command(text: string): void {
    const spoken = SpokenText.of(text);
    if (spoken.isEmpty) return; // 아직 기다리는 중(정한 시간이 지나면 저절로 쉰다)
    const now = Date.now();
    this.ear = this.ear.done();
    if (this.pet !== null) this.pet = this.pet.dismiss(now, Math.random);
    if (spoken.isCancel) {
      this.say('알겠어요.', 2500);
      return;
    }
    const task = spoken.forTask();
    // 주변 소리·영상 속 말로 일이 맡겨지지 않게, 델피를 눌러 확인해야 맡긴다
    this.pending = { task, until: now + CONFIRM_MS };
    this.say(`“${task.length > 40 ? `${task.slice(0, 40)}…` : task}” 맡길까요? 저를 누르면 맡겨요.`, CONFIRM_MS);
  }

  /** 확인을 기다리는 일이 있으면 맡긴다. 맡길 것이 없었으면 false */
  private submitPending(): boolean {
    const pending = this.pending;
    this.pending = null;
    if (pending === null || Date.now() > pending.until) return false;
    const now = Date.now();
    const task = pending.task;
    const job = this.deps.submit(task);
    this.deps.log(job === null ? '일 맡기기 실패' : `일 맡김 ${job.id}`);
    if (job === null) {
      this.say('지금은 일을 맡을 수 없어요. 저를 눌러 rauha 창을 확인해 주세요.', 7000);
      return true;
    }
    this.lastJob = job.id;
    this.lastFromScreen = false;
    if (this.pet !== null) this.pet = this.pet.working(now);
    this.say(`“${task.length > 40 ? `${task.slice(0, 40)}…` : task}” 맡을게요!`, 6000);
    this.push();
    return true;
  }

  private async listen(samples: Float32Array): Promise<string> {
    this.thinkingCount += 1;
    this.push();
    try {
      const started = Date.now();
      const text = await this.transcriber.transcribe(samples);
      // 말한 내용은 기록에 남기지 않는다(확인용 실행만 글을 남긴다)
      this.deps.log(`받아씀 ${text.length}자, ${Date.now() - started}ms${!app.isPackaged && process.env['RAUHA_DELFI_FEED'] !== undefined ? `: ${text}` : ''}`);
      return text;
    } finally {
      this.thinkingCount -= 1;
      this.push();
    }
  }

  private addSample(print: ReturnType<typeof mfcc>): void {
    const next = this.templates.add(print);
    if (next === this.templates) {
      this.say('조금 더 또렷하게 한 번 더요!', 4000);
      return;
    }
    this.templates = next;
    if (this.templates.count < WAKE_SAMPLES_NEEDED) {
      this.say(`좋아요! (${this.templates.count}/${WAKE_SAMPLES_NEEDED}) 한 번 더 "델피"`, 8000);
      return;
    }
    this.ear = this.ear.done();
    writeJson(this.voiceFile, WakeTemplatesDto.fromEntity(this.templates));
    this.say('목소리 외웠어요! 이제 "델피~" 하고 불러 주세요.', 6000);
  }

  private startTraining(): void {
    if (!this.prefs.mic) this.setMic(true);
    this.templates = this.templates.reset();
    this.ear = this.ear.train();
    this.say(`"델피"라고 ${WAKE_SAMPLES_NEEDED}번, 한 번씩 쉬면서 불러 주세요.`, 10_000);
  }

  /** 델피가 마지막으로 맡은 일 */
  get lastJobId(): string | null {
    return this.lastJob;
  }

  private quick(mode: QuickMode): boolean {
    const w = this.window;
    if (w === null || w.isDestroyed() || this.deps.openQuick === undefined) return false;
    return this.deps.openQuick(mode, w.getBounds());
  }

  /** 예전 우클릭 메뉴: 이제 대화창 ⋯ 에서 연다 */
  async showMenu(): Promise<void> {
    const tools = await (this.deps.toolItems?.() ?? Promise.resolve([])).catch(() => []);
    const w = this.window;
    if (w === null || w.isDestroyed()) return;
    Menu.buildFromTemplate([
      { label: 'rauha 열기', click: () => this.deps.openMain(this.lastJob) },
      ...(this.deps.openQuick === undefined
        ? []
        : [
            { label: '할 일 추가…', click: () => void this.quick('todo') },
            { label: '메모 남기기…', click: () => void this.quick('memo') },
          ]),
      ...(tools.length === 0 ? [] : [{ label: '탭 바로가기', submenu: tools }]),
      { type: 'separator' },
      ...(this.deps.meetingItems?.() ?? []),
      { type: 'separator' },
      { label: this.meetingBusy ? '"델피~" 듣기 (회의 중 쉼)' : '"델피~" 듣기 (마이크)', type: 'checkbox', checked: this.prefs.mic, enabled: !this.meetingBusy, click: () => this.setMic(!this.prefs.mic) },
      { label: this.templates.ready ? '내 목소리로 이름 다시 알려 주기' : '내 목소리로 이름 알려 주기', click: () => this.startTraining() },
      { type: 'separator' },
      { label: '다른 모니터로 보내기', click: () => this.sendToNextDisplay() },
      { label: '델피 숨기기', click: () => this.hide() },
    ]).popup({ window: w });
  }

  private say(text: string, ms: number): void {
    if (this.pet !== null) this.pet = this.pet.say(text, Date.now(), ms);
    this.push();
  }

  private get listening(): boolean {
    return this.prefs.mic && !this.meetingBusy;
  }

  private micState(): MicState {
    if (!this.listening) return 'off';
    if (this.ear.training) return 'training';
    return this.transcriber.state === 'loading' ? 'loading' : 'on';
  }

  private push(force = false): void {
    const w = this.window;
    if (w === null || w.isDestroyed() || this.pet === null) return;
    const now = Date.now();
    const chosen = this.deps.look();
    if (!this.introOver && now - this.shownAt >= INTRO_MS) {
      this.introOver = true;
      if (handsOver(chosen)) this.pet = this.pet.say('델피랑 교대했어요! 이제 제가 곁에 있을게요.', now, 4000);
    }
    const view: PetView = { mode: this.pet.mode, facing: this.pet.facing, bubble: this.pet.bubble(now), thinking: this.thinkingCount > 0, mic: this.micState(), ...lookAt(chosen, this.shownAt, now) };
    const key = JSON.stringify(view);
    if (!force && key === this.lastView) return;
    this.lastView = key;
    w.webContents.send(PET_IPC.view, view);
  }

  private setPrefs(next: Prefs): void {
    const same = next.visible === this.prefs.visible && next.mic === this.prefs.mic;
    this.prefs = next;
    writeJson(this.prefsFile, next);
    if (!same) this.deps.changed();
  }
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

function writeJson(file: string, value: unknown): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(value));
    renameSync(temp, file);
  } catch {
    /* 못 적어도 이번 실행은 그대로 간다 */
  }
}

/** 처음에는 Windows 에서만 보이고, 마이크는 사용자가 켤 때까지 꺼 둔다 */
function readPrefs(file: string): Prefs {
  const raw = readJson(file) as { visible?: unknown; mic?: unknown } | null;
  return {
    visible: typeof raw?.visible === 'boolean' ? raw.visible : process.platform === 'win32',
    mic: raw?.mic === true,
  };
}
