/**
 * 하루 기억 기록기: 30초마다 맨 앞 창을 한 번 읽고(자리 비움·잠금이면 건너뜀), 가리고, 구간으로 이어 닫힌 구간을 파일에 쓴다.
 * 판단은 ActivitySampleDto(가리기)·ActivityTimeline(구간)이 하고 여기서는 부르고 쓰기만 한다.
 */
import { ActivitySampleDto } from '../../shared/activity/activity-sample.js';
import { ActivityTimeline, type ActivitySpan } from '../../shared/activity/activity-log.js';

export interface ForegroundReader {
  read(): Promise<unknown>;
  stop(): void;
}

export interface DayMemorySettings {
  readonly enabled: boolean;
  readonly titles: boolean;
  readonly excluded: readonly string[];
}

export interface ActivityRecorderDeps {
  /** 창 읽기를 만든다(실패하면 버리고 다시 만든다) */
  readonly reader: () => ForegroundReader;
  readonly write: (span: ActivitySpan) => void;
  readonly idleSeconds: () => number;
  readonly locked: () => boolean;
  readonly now: () => number;
  readonly settings: () => DayMemorySettings;
}

/** 이만큼 손을 안 대면 자리 비움으로 본다 */
const AWAY_SECONDS = 300;

export class ActivityRecorder {
  private timeline = ActivityTimeline.of([]);
  private current: ForegroundReader | null = null;

  constructor(private readonly deps: ActivityRecorderDeps) {}

  get open(): ActivitySpan | null {
    return this.timeline.open;
  }

  async tick(): Promise<void> {
    const s = this.deps.settings();
    if (!s.enabled) {
      this.stop();
      return;
    }
    if (this.deps.locked() || this.deps.idleSeconds() >= AWAY_SECONDS) {
      this.observe(null);
      return;
    }
    this.current ??= this.deps.reader();
    let raw: unknown;
    try {
      raw = await this.current.read();
    } catch {
      this.current.stop();
      this.current = null;
      this.observe(null);
      return;
    }
    this.observe(ActivitySampleDto.from(raw, { titles: s.titles, excluded: s.excluded }));
  }

  /** 끄거나 앱을 끝낼 때: 열린 구간을 쓰고 읽기를 멈춘다 */
  stop(): void {
    this.observe(null);
    this.current?.stop();
    this.current = null;
  }

  private observe(sample: Parameters<ActivityTimeline['observe']>[0]): void {
    const { timeline, closed } = this.timeline.observe(sample, this.deps.now());
    this.timeline = timeline;
    if (closed !== null) this.deps.write(closed);
  }
}
