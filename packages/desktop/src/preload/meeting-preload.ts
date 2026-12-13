import { contextBridge, ipcRenderer } from 'electron';
import { MEETING_IPC, type MeetingBridge, type MeetingView } from '../shared/meeting-ipc.js';

/** 회의 알약·붙여넣기 창에만 여는 좁은 다리 */
const bridge: MeetingBridge = {
  segment: (speaker, offsetMs, samples) => {
    if (!(samples instanceof Float32Array)) return;
    ipcRenderer.send(MEETING_IPC.segment, speaker === 'them' ? 'them' : 'me', Number(offsetMs), samples);
  },
  micOnly: () => ipcRenderer.send(MEETING_IPC.micOnly),
  stop: () => ipcRenderer.send(MEETING_IPC.stop),
  paste: (text) => ipcRenderer.send(MEETING_IPC.paste, String(text).slice(0, 400_000)),
  cancel: () => ipcRenderer.send(MEETING_IPC.cancel),
  onFinish: (listener) => void ipcRenderer.on(MEETING_IPC.finish, () => listener()),
  onView: (listener) => void ipcRenderer.on(MEETING_IPC.view, (_e, view: MeetingView) => listener(view)),
};
contextBridge.exposeInMainWorld('meeting', bridge);
