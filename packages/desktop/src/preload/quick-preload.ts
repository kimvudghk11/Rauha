import { contextBridge, ipcRenderer } from 'electron';
import { QUICK_IPC, type QuickBridge, type QuickView } from '../shared/quick-panel.js';

/** 델피 빠른 창에만 여는 좁은 다리(메인 창의 window.rauha 와 따로) */
const bridge: QuickBridge = {
  answer: (id, kind) => ipcRenderer.send(QUICK_IPC.answer, String(id), kind === 'once' ? 'once' : 'deny'),
  followUp: (jobId, text) => ipcRenderer.send(QUICK_IPC.followUp, String(jobId), String(text).slice(0, 20_000)),
  add: (kind, text) => ipcRenderer.send(QUICK_IPC.add, kind === 'memo' ? 'memo' : 'todo', String(text).slice(0, 4000)),
  openMain: (jobId) => ipcRenderer.send(QUICK_IPC.openMain, typeof jobId === 'string' ? jobId : null),
  hide: () => ipcRenderer.send(QUICK_IPC.hide),
  say: (text) => ipcRenderer.send(QUICK_IPC.say, String(text).slice(0, 20_000)),
  session: (id) => ipcRenderer.send(QUICK_IPC.session, typeof id === 'string' ? id : null),
  menu: () => ipcRenderer.send(QUICK_IPC.menu),
  fit: (height) => ipcRenderer.send(QUICK_IPC.fit, Number(height)),
  resize: (width, height) => ipcRenderer.send(QUICK_IPC.resize, Number(width), Number(height)),
  pin: (on) => ipcRenderer.send(QUICK_IPC.pin, on === true),
  collapse: (on) => ipcRenderer.send(QUICK_IPC.collapse, on === true),
  onView: (listener) => void ipcRenderer.on(QUICK_IPC.view, (_e, view: QuickView) => listener(view)),
};
contextBridge.exposeInMainWorld('quick', bridge);
