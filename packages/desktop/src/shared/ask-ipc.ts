import type { AskPanelState, CaptureOutcome } from './screen-ask.js';

/** 떠 있는 질문 창이 쓰는 통로. 이 창은 'ask:' 로 시작하는 통로만 쓸 수 있다(ipc-guard) */
export const ASK_IPC = {
  /** 창 → main: 질문 보내기(text, withShot) */
  submit: 'ask:submit',
  hide: 'ask:hide',
  /** 창 → main: 본 창에서 이 질문(일) 이어 보기 */
  openMain: 'ask:open-main',
  /** 창 → main: 맥 화면 기록 권한 설정 열기 */
  openPermission: 'ask:open-permission',
  /** 창 → main: 앞 질문의 답으로 돌아가기 */
  lastAnswer: 'ask:last-answer',
  /** 창 → main: 내용 높이(창 높이를 맞춘다) */
  fit: 'ask:fit',
  /** main → 창: 보일 것 */
  view: 'ask:view',
} as const;

export const isAskChannel = (channel: string): boolean => channel.startsWith('ask:');

export interface AskView {
  readonly capture: CaptureOutcome;
  readonly state: AskPanelState;
  /** 앞 질문이 있어 "Last answer" 로 돌아갈 수 있는지 */
  readonly hasLast: boolean;
  /** 이 그림이 새로 연 창인지(입력칸을 비우고 포커스) */
  readonly fresh: boolean;
  /** 이 답의 질문 글(새로 연 빈 창이면 null) */
  readonly question: string | null;
}

export interface AskBridge {
  submit(text: string, withShot: boolean): void;
  hide(): void;
  openMain(): void;
  openPermission(): void;
  lastAnswer(): void;
  fit(height: number): void;
  onView(listener: (view: AskView) => void): void;
}
