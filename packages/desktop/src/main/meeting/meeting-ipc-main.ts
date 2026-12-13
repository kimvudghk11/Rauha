import type { IpcMain } from 'electron';
import { MEETING_IPC, MEETING_MAX_SAMPLES } from '../../shared/meeting-ipc.js';
import type { MeetingService } from './meeting-service.js';
import type { MeetingWindow } from './meeting-window.js';

/** 회의 창에서 오는 요청(보낸 곳 확인은 main 의 guardIpcMain 이 'meeting:' 통로에 대해 한다) */
export function registerMeetingIpc(ipc: IpcMain, service: () => MeetingService | null, windows: () => MeetingWindow | null, log: (line: string) => void): void {
  ipc.on(MEETING_IPC.segment, (_e, speaker: unknown, offsetMs: unknown, samples: unknown) => {
    if (!(samples instanceof Float32Array) || samples.length === 0 || samples.length > MEETING_MAX_SAMPLES) return;
    const offset = typeof offsetMs === 'number' && Number.isFinite(offsetMs) && offsetMs >= 0 ? offsetMs : 0;
    void service()
      ?.segment(speaker === 'them' ? 'them' : 'me', offset, samples)
      .catch((error: unknown) => log(`회의 받아쓰기 실패: ${error instanceof Error ? error.message : String(error)}`));
  });
  ipc.on(MEETING_IPC.micOnly, () => service()?.micOnly());
  ipc.on(MEETING_IPC.stop, () => void service()?.stop());
  ipc.on(MEETING_IPC.paste, (_e, text: unknown) => {
    if (typeof text !== 'string' || text.trim() === '') return;
    windows()?.closePaste();
    void service()?.pasted(text);
  });
  ipc.on(MEETING_IPC.cancel, () => windows()?.closePaste());
}
