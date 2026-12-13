import type { MeetingView } from './meeting/meeting-view.js';

/** 회의 알약·붙여넣기 창이 쓰는 통로. 이 창은 'meeting:' 로 시작하는 통로만 쓸 수 있다(ipc-guard) */
export const MEETING_IPC = {
  /** 창 → main: 받아쓸 소리 한 조각(speaker, offsetMs, 16kHz Float32Array) */
  segment: 'meeting:segment',
  /** 창 → main: 컴퓨터 소리를 못 받아 마이크만 쓴다 */
  micOnly: 'meeting:mic-only',
  /** 창 → main: 회의 끝내기 */
  stop: 'meeting:stop',
  /** 창 → main: 붙여 넣은 회의 기록 정리하기 */
  paste: 'meeting:paste',
  /** 창 → main: 붙여넣기 창 닫기 */
  cancel: 'meeting:cancel',
  /** main → 창: 보일 것 */
  view: 'meeting:view',
  /** main → 알약: 남은 소리를 보내고 끝내기(메뉴에서 끝낼 때 마지막 말을 잃지 않게) */
  finish: 'meeting:finish',
} as const;

export const isMeetingChannel = (channel: string): boolean => channel.startsWith('meeting:');

/** 소리 한 조각의 상한(16kHz 60초) */
export const MEETING_MAX_SAMPLES = 16000 * 60;

export type { MeetingView };

export interface MeetingBridge {
  segment(speaker: 'me' | 'them', offsetMs: number, samples: Float32Array): void;
  micOnly(): void;
  stop(): void;
  paste(text: string): void;
  cancel(): void;
  onView(listener: (view: MeetingView) => void): void;
  onFinish(listener: () => void): void;
}
