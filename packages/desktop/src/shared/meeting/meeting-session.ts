/** 회의 하나의 최대 길이(3시간). 넘으면 스스로 끝내고 정리한다 */
export const MEETING_MAX_MS = 3 * 60 * 60 * 1000;

type State = { readonly kind: 'idle' } | { readonly kind: 'recording'; readonly startedAt: number; readonly micOnly: boolean } | { readonly kind: 'summarizing' };

const two = (n: number): string => String(n).padStart(2, '0');

/** 회의 받아쓰기 상태: 쉼 → 받아쓰는 중 → 정리 중 → 쉼. 맞지 않는 때의 요청은 아무것도 바꾸지 않는다. */
export class MeetingSession {
  private constructor(private readonly state: State) {}

  static idle(): MeetingSession {
    return new MeetingSession({ kind: 'idle' });
  }

  get isRecording(): boolean {
    return this.state.kind === 'recording';
  }

  get isSummarizing(): boolean {
    return this.state.kind === 'summarizing';
  }

  get micOnly(): boolean {
    return this.state.kind === 'recording' && this.state.micOnly;
  }

  get startedAt(): number | null {
    return this.state.kind === 'recording' ? this.state.startedAt : null;
  }

  start(nowMs: number): MeetingSession {
    return this.state.kind === 'idle' ? new MeetingSession({ kind: 'recording', startedAt: nowMs, micOnly: false }) : this;
  }

  /** 컴퓨터 소리를 못 받아 마이크만 쓰는 중 */
  withMicOnly(): MeetingSession {
    return this.state.kind === 'recording' && !this.state.micOnly ? new MeetingSession({ ...this.state, micOnly: true }) : this;
  }

  stop(): MeetingSession {
    return this.state.kind === 'recording' ? new MeetingSession({ kind: 'summarizing' }) : this;
  }

  done(): MeetingSession {
    return this.state.kind === 'summarizing' ? MeetingSession.idle() : this;
  }

  overLimit(nowMs: number): boolean {
    return this.state.kind === 'recording' && nowMs - this.state.startedAt >= MEETING_MAX_MS;
  }

  /** 늘 떠 있는 알약에 쓰는 글 */
  pillText(nowMs: number): string {
    if (this.state.kind === 'summarizing') return '회의 정리하는 중…';
    if (this.state.kind === 'idle') return '';
    const sec = Math.max(0, Math.floor((nowMs - this.state.startedAt) / 1000));
    const h = Math.floor(sec / 3600);
    const clock = h > 0 ? `${h}:${two(Math.floor((sec % 3600) / 60))}:${two(sec % 60)}` : `${two(Math.floor(sec / 60))}:${two(sec % 60)}`;
    return `● 회의 받아쓰는 중 ${clock}${this.state.micOnly ? ' · 상대 소리를 못 들어요(마이크만)' : ''}`;
  }
}
