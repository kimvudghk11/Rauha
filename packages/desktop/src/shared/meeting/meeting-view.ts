/** 회의 알약에 보일 것(main → 창) */
export interface MeetingView {
  readonly state: 'idle' | 'recording' | 'summarizing';
  readonly pill: string;
  readonly micOnly: boolean;
  /** 정리하지 못하고 남은 회의(다시 정리할 수 있음) */
  readonly failedId: string | null;
}
