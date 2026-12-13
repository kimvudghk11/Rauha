import type { MeetingBridge, MeetingView } from '../shared/meeting-ipc.js';
import { MeetingChunker } from '../shared/voice/meeting-chunker.js';
import { toSixteenK } from '../shared/voice/speech-gate.js';
import { el } from './dom.js';

/**
 * 회의 창 화면. mode=pill: 받아쓰는 중 알약 + 소리 받기(마이크 = 나, 컴퓨터 소리 = 상대). mode=paste: 회의 기록 붙여넣기.
 * 소리는 30초 조각으로 main 에 보내고 여기서도 남기지 않는다. 글은 textContent 로만 넣는다.
 */
const meeting = (window as unknown as { meeting: MeetingBridge }).meeting;
const root = document.getElementById('meeting') as HTMLElement;
const params = new URLSearchParams(location.search);
const mode = params.get('mode') === 'paste' ? 'paste' : 'pill';
/** 확인용 실행은 진짜 마이크·컴퓨터 소리를 열지 않는다(시험 소리를 main 이 직접 넣는다) */
const listen = params.get('listen') !== '0';
document.body.classList.add(mode);

interface Tap {
  flush(): void;
  stop(): void;
}

let startedAt = 0;

/** 소리 줄기 하나를 30초 조각으로 잘라 보낸다 */
function tap(stream: MediaStream, speaker: 'me' | 'them'): Tap {
  const audio = new AudioContext();
  const source = audio.createMediaStreamSource(stream);
  // ScriptProcessor 는 오래된 방식이지만 파일 하나로 끝난다(델피 마이크와 같은 방식)
  const proc = audio.createScriptProcessor(4096, 1, 1);
  const mute = audio.createGain();
  mute.gain.value = 0;
  const chunker = MeetingChunker.start(audio.sampleRate);
  const send = (seg: Float32Array | null): void => {
    if (seg === null) return;
    const offset = Math.max(0, Date.now() - startedAt - Math.round((seg.length / audio.sampleRate) * 1000));
    meeting.segment(speaker, offset, toSixteenK(seg, audio.sampleRate));
  };
  proc.onaudioprocess = (e) => send(chunker.push(new Float32Array(e.inputBuffer.getChannelData(0))));
  source.connect(proc);
  proc.connect(mute);
  mute.connect(audio.destination);
  return {
    flush: () => send(chunker.flush()),
    stop() {
      proc.disconnect();
      source.disconnect();
      for (const t of stream.getTracks()) t.stop();
      void audio.close();
    },
  };
}

let taps: Tap[] | null = null;

async function startCapture(): Promise<void> {
  taps = [];
  startedAt = Date.now();
  const mine = taps;
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    if (taps === mine) mine.push(tap(mic, 'me'));
    else for (const t of mic.getTracks()) t.stop();
  } catch {
    // 마이크가 없어도 상대 소리는 받는다
  }
  try {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    for (const t of screen.getVideoTracks()) t.stop(); // 화면은 쓰지 않는다
    if (screen.getAudioTracks().length === 0 || taps !== mine) {
      for (const t of screen.getTracks()) t.stop();
      if (taps === mine) meeting.micOnly();
    } else mine.push(tap(new MediaStream(screen.getAudioTracks()), 'them'));
  } catch {
    if (taps === mine) meeting.micOnly();
  }
}

function stopCapture(flush: boolean): void {
  const current = taps;
  taps = null;
  for (const t of current ?? []) {
    if (flush) t.flush();
    t.stop();
  }
}

function pill(): void {
  const box = el('div', 'meet-pill');
  const dot = el('span', 'meet-dot');
  const text = el('span', 'meet-text', '● 회의 받아쓰는 중');
  const stop = el('button', 'btn sm meet-stop', '끝내기');
  const finish = (): void => {
    stop.disabled = true;
    stopCapture(true);
    meeting.stop();
  };
  stop.addEventListener('click', finish);
  meeting.onFinish(finish);
  box.append(dot, text, stop);
  root.append(box);
  meeting.onView((v: MeetingView) => {
    text.textContent = v.pill.replace(/^● /, '');
    text.title = v.pill;
    dot.hidden = v.state !== 'recording';
    stop.hidden = v.state !== 'recording';
    if (v.state === 'recording' && taps === null && listen) void startCapture();
    if (v.state !== 'recording' && taps !== null) stopCapture(false);
  });
}

function paste(): void {
  const box = el('div', 'meet-paste');
  const hint = el('p', undefined, 'Teams·Zoom·Meet 이 만든 회의 기록을 붙여 넣으면 요약과 내 할 일을 정리해 할 일 탭에 넣어요.');
  const area = el('textarea');
  area.placeholder = '회의 기록 붙여넣기 (Ctrl+V)';
  const row = el('div', 'meet-row');
  const cancel = el('button', 'btn', '취소');
  const go = el('button', 'btn primary', '정리하기');
  go.disabled = true;
  area.addEventListener('input', () => (go.disabled = area.value.trim() === ''));
  cancel.addEventListener('click', () => meeting.cancel());
  go.addEventListener('click', () => {
    go.disabled = true;
    meeting.paste(area.value);
  });
  row.append(cancel, go);
  box.append(hint, area, row);
  root.append(box);
  area.focus();
}

if (mode === 'paste') paste();
else pill();
