import { contextBridge, ipcRenderer } from 'electron';
import { ASK_IPC, type AskBridge, type AskView } from '../shared/ask-ipc.js';

/** 떠 있는 질문 창에만 여는 좁은 다리(메인 창의 window.rauha 와 따로) */
const bridge: AskBridge = {
  submit: (text, withShot) => ipcRenderer.send(ASK_IPC.submit, String(text).slice(0, 20_000), withShot === true),
  hide: () => ipcRenderer.send(ASK_IPC.hide),
  openMain: () => ipcRenderer.send(ASK_IPC.openMain),
  openPermission: () => ipcRenderer.send(ASK_IPC.openPermission),
  lastAnswer: () => ipcRenderer.send(ASK_IPC.lastAnswer),
  fit: (height) => ipcRenderer.send(ASK_IPC.fit, Number(height)),
  onView: (listener) => void ipcRenderer.on(ASK_IPC.view, (_e, view: AskView) => listener(view)),
};
contextBridge.exposeInMainWorld('ask', bridge);
