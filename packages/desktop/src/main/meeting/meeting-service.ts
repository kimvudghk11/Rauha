/**
 * 회의 비서 흐름: 시작 → 조각 받아쓰기(파일에 덧붙임) → 끝내기 → Claude 정리 → 할 일 카드·회의 노트.
 * 판단은 MeetingSession(상태)·AsrPace(모델)·MeetingTranscript(글)이 하고, 여기서는 불러오고 부르고 저장만 한다.
 */
import type { MeetingSummary } from '@rauha/core';
import type { MeetingFiles } from './meeting-files.js';
import { MeetingSession } from '../../shared/meeting/meeting-session.js';
import { AsrPace, ASR_TURBO } from '../../shared/meeting/asr-pace.js';
import type { Speaker } from '../../shared/meeting/meeting-transcript.js';
import type { MeetingView } from '../../shared/meeting/meeting-view.js';
import { meetingNoteMarkdown, meetingTodoCard, type MeetingTodoCard } from '../../shared/meeting/meeting-result.js';

export interface MeetingServiceDeps {
  readonly files: MeetingFiles;
  readonly transcribe: (model: string, samples: Float32Array) => Promise<string>;
  readonly summarize: (transcript: string, pasted: boolean) => Promise<MeetingSummary>;
  readonly addTodo: (card: MeetingTodoCard) => Promise<void>;
  readonly addNote: (title: string, summary: string, notePath: string) => Promise<void>;
  readonly onChange: (view: MeetingView) => void;
  readonly notify: (text: string) => void;
  readonly now: () => number;
  readonly newId: () => string;
  readonly firstModel?: string;
  /** 이 모델이 이미 올라와 있는지(내려받는 중에 처리한 조각은 속도 판단에서 뺀다) */
  readonly isReady?: (model: string) => boolean;
  /** 알약에 "남은 소리를 보내고 끝내기"를 부탁한다. 알약이 없으면 false */
  readonly requestFinish?: () => boolean;
}

export type { MeetingView };

const SAMPLE_RATE = 16000;
/** 알약에 끝내기를 부탁하고 이만큼 기다려도 안 끝나면 그냥 끝낸다 */
const FINISH_WAIT_MS = 5000;

export class MeetingService {
  private session = MeetingSession.idle();
  private pace: AsrPace;
  private id: string | null = null;
  private failedId: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private finishAskedAt: number | null = null;

  constructor(private readonly deps: MeetingServiceDeps) {
    this.pace = AsrPace.start(deps.firstModel ?? ASR_TURBO);
  }

  get view(): MeetingView {
    const state = this.session.isRecording ? 'recording' : this.session.isSummarizing ? 'summarizing' : 'idle';
    return { state, pill: this.session.pillText(this.deps.now()), micOnly: this.session.micOnly, failedId: this.failedId };
  }

  start(): boolean {
    const next = this.session.start(this.deps.now());
    if (next === this.session) return false;
    this.session = next;
    this.pace = AsrPace.start(this.deps.firstModel ?? ASR_TURBO);
    this.id = this.deps.newId();
    this.finishAskedAt = null;
    this.deps.files.open(this.id);
    this.changed();
    return true;
  }

  micOnly(): void {
    this.session = this.session.withMicOnly();
    this.changed();
  }

  /** 소리 한 조각(16kHz)을 받아쓴다. offsetMs = 회의 시작부터 이 조각이 시작된 시각 */
  segment(speaker: Speaker, offsetMs: number, samples: Float32Array): Promise<void> {
    const id = this.id;
    if (!this.session.isRecording || id === null) return Promise.resolve();
    const run = this.queue.then(async () => {
      const model = this.pace.model;
      const warm = this.deps.isReady?.(model) ?? true;
      const began = this.deps.now();
      const text = await this.deps.transcribe(model, samples);
      if (warm) this.pace = this.pace.record((samples.length / SAMPLE_RATE) * 1000, this.deps.now() - began);
      this.deps.files.append(id, { speaker, atMs: offsetMs, text });
    });
    this.queue = run.catch(() => undefined);
    return this.queue.then(() => undefined);
  }

  /** 메뉴·한도에서 끝내기: 알약이 남은 말을 보내고 끝내게 부탁하고, 알약이 없으면 바로 끝낸다 */
  async finish(): Promise<void> {
    if (!this.session.isRecording || this.finishAskedAt !== null) return;
    if (this.deps.requestFinish?.() === true) {
      this.finishAskedAt = this.deps.now();
      return;
    }
    await this.stop();
  }

  /** 1초마다: 알약 글을 바꾸고, 3시간이 지났으면 끝내고, 부탁한 끝내기가 늦으면 그냥 끝낸다 */
  async tick(): Promise<void> {
    const now = this.deps.now();
    if (this.finishAskedAt !== null && now - this.finishAskedAt >= FINISH_WAIT_MS) {
      await this.stop();
      return;
    }
    if (this.finishAskedAt === null && this.session.overLimit(now)) {
      this.deps.notify('회의가 3시간이 넘어 받아쓰기를 끝내고 정리할게요.');
      await this.finish();
      return;
    }
    if (this.session.isRecording) this.changed();
  }

  async stop(): Promise<void> {
    const next = this.session.stop();
    const id = this.id;
    if (next === this.session || id === null) return;
    this.session = next;
    this.finishAskedAt = null;
    this.changed();
    // 이미 들어온 조각은 다 받아쓴 뒤에 정리한다
    await this.queue;
    this.id = null;
    await this.summarizeFile(id);
    this.session = this.session.done();
    this.changed();
  }

  /** 정리하지 못한 회의를 다시 정리한다(앱을 다시 켰거나 정리가 실패했을 때) */
  async retry(id: string): Promise<void> {
    if (this.failedId === id) this.failedId = null;
    await this.summarizeFile(id);
    this.changed();
  }

  /** 회의 앱이 만든 기록을 붙여 넣으면 같은 정리를 한다 */
  async pasted(text: string): Promise<void> {
    const body = text.trim();
    if (body === '') return;
    try {
      const summary = await this.deps.summarize(body, true);
      await this.deliver(summary, meetingNoteMarkdown(summary, body, new Date(this.deps.now()).toISOString()), null);
    } catch {
      this.deps.notify('붙여 넣은 회의 기록을 정리하지 못했어요. 로그인과 사용 한도를 확인하고 다시 붙여 넣어 주세요.');
    }
  }

  private async summarizeFile(id: string): Promise<void> {
    const transcript = this.deps.files.read(id);
    if (transcript.isEmpty) {
      this.deps.files.drop(id);
      this.deps.notify('받아쓴 말이 없어요. 마이크와 컴퓨터 소리를 확인해 주세요.');
      return;
    }
    try {
      const summary = await this.deps.summarize(transcript.toPrompt(), false);
      await this.deliver(summary, meetingNoteMarkdown(summary, transcript, new Date(this.deps.now()).toISOString()), id);
    } catch {
      this.failedId = id;
      this.deps.notify('회의를 정리하지 못했어요. 받아쓴 글은 남아 있어요. 트레이 메뉴의 "회의 다시 정리"를 눌러 주세요.');
    }
  }

  private async deliver(summary: MeetingSummary, noteMd: string, id: string | null): Promise<void> {
    const card = meetingTodoCard(summary);
    const notePath = this.deps.files.finish(id ?? this.deps.newId(), noteMd);
    await this.deps.addTodo(card);
    await this.deps.addNote(card.title, summary.summary, notePath);
    this.deps.notify(`회의 정리했어요! 할 일 ${card.checklist.length}개를 할 일 탭에 넣었어요.`);
  }

  private changed(): void {
    this.deps.onChange(this.view);
  }
}
