import { describe, expect, it } from 'vitest';
import { MeetingTranscript } from './meeting-transcript.js';
import { MeetingSession, MEETING_MAX_MS } from './meeting-session.js';
import { AsrPace, ASR_TURBO, ASR_SMALL } from './asr-pace.js';

describe('받아쓴 회의 글', () => {
  it('나와 상대 줄을 시간순으로 합친다', () => {
    const t = MeetingTranscript.empty()
      .add({ speaker: 'them', atMs: 2000, text: '내일까지 돼요?' })
      .add({ speaker: 'me', atMs: 1000, text: '시작할게요' })
      .add({ speaker: 'me', atMs: 3000, text: '네 제가 할게요' });
    expect(t.toPrompt()).toBe('나: 시작할게요\n상대: 내일까지 돼요?\n나: 네 제가 할게요');
  });
  it('빈 글은 넣지 않는다', () => {
    const t = MeetingTranscript.empty();
    expect(t.add({ speaker: 'me', atMs: 1, text: '  ' })).toBe(t);
    expect(t.isEmpty).toBe(true);
  });
  it('파일 줄을 다시 읽으면 같은 글이 된다(탭·줄바꿈은 공백)', () => {
    const lines = [
      { speaker: 'me' as const, atMs: 5, text: '첫\t줄\n이어서' },
      { speaker: 'them' as const, atMs: 9, text: '둘째' },
    ];
    const file = lines.map((l) => MeetingTranscript.fileLine(l)).join('');
    const t = MeetingTranscript.fromFile(file);
    expect(t.lines).toEqual([
      { speaker: 'me', atMs: 5, text: '첫 줄 이어서' },
      { speaker: 'them', atMs: 9, text: '둘째' },
    ]);
  });
  it('받아쓰기가 같은 말을 4번 넘게 되풀이하면(환각) 한 번만 남긴다', () => {
    const t = MeetingTranscript.empty().add({ speaker: 'me', atMs: 0, text: `아 갔어 벌써? ${'와 '.repeat(300)}` });
    expect(t.lines[0]!.text).toBe('아 갔어 벌써? 와');
  });
  it('짧은 구절이 되풀이되어도 한 번만 남긴다', () => {
    const t = MeetingTranscript.empty().add({ speaker: 'them', atMs: 0, text: '좋아요. 감사합니다. 감사합니다. 감사합니다. 감사합니다. 감사합니다.' });
    expect(t.lines[0]!.text).toBe('좋아요. 감사합니다.');
  });
  it('세 번까지의 되풀이는 그대로 둔다(진짜 말일 수 있다)', () => {
    const t = MeetingTranscript.empty().add({ speaker: 'me', atMs: 0, text: '네 네 네 알겠습니다' });
    expect(t.lines[0]!.text).toBe('네 네 네 알겠습니다');
  });
  it('깨진 파일 줄은 건너뛴다', () => {
    const t = MeetingTranscript.fromFile('abc\n12\tme\t좋아요\n3\tthey\t틀림\n\n');
    expect(t.lines).toEqual([{ speaker: 'me', atMs: 12, text: '좋아요' }]);
  });
});

describe('회의 상태', () => {
  const start = 1_000_000;
  it('받아쓰는 중 알약 글은 경과 시간을 mm:ss, 1시간 넘으면 h:mm:ss', () => {
    const s = MeetingSession.idle().start(start);
    expect(s.pillText(start + 724_000)).toBe('● 회의 받아쓰는 중 12:04');
    expect(s.pillText(start + 3_725_000)).toBe('● 회의 받아쓰는 중 1:02:05');
  });
  it('마이크만이면 알약에 "상대 소리를 못 들어요(마이크만)"', () => {
    expect(MeetingSession.idle().start(start).withMicOnly().pillText(start)).toContain('상대 소리를 못 들어요(마이크만)');
  });
  it('받아쓰는 중에 다시 시작하면 그대로', () => {
    const s = MeetingSession.idle().start(start);
    expect(s.start(start + 5)).toBe(s);
  });
  it('정리 중에 끝내기는 그대로, 정리가 끝나면 쉼', () => {
    const s = MeetingSession.idle().start(start).stop();
    expect(s.isSummarizing).toBe(true);
    expect(s.stop()).toBe(s);
    expect(s.done().isRecording || s.done().isSummarizing).toBe(false);
  });
  it('쉬는 중에는 끝내기·마이크만이 아무것도 하지 않는다', () => {
    const s = MeetingSession.idle();
    expect(s.stop()).toBe(s);
    expect(s.withMicOnly()).toBe(s);
  });
  it('3시간이 지나면 한도를 넘었다', () => {
    const s = MeetingSession.idle().start(start);
    expect(s.overLimit(start + MEETING_MAX_MS - 1)).toBe(false);
    expect(s.overLimit(start + MEETING_MAX_MS)).toBe(true);
    expect(MeetingSession.idle().overLimit(start + MEETING_MAX_MS * 2)).toBe(false);
  });
});

describe('받아쓰기 모델 속도', () => {
  it('처음 3조각 평균이 70%를 넘으면 small 로 내린다', () => {
    const p = AsrPace.start(ASR_TURBO).record(30_000, 25_000).record(30_000, 22_000).record(30_000, 20_000);
    expect(p.model).toBe(ASR_SMALL);
  });
  it('70% 이하면 turbo 를 유지한다', () => {
    const p = AsrPace.start(ASR_TURBO).record(30_000, 21_000).record(30_000, 18_000).record(30_000, 20_000);
    expect(p.model).toBe(ASR_TURBO);
  });
  it('3조각 전에는 판단하지 않는다', () => {
    expect(AsrPace.start(ASR_TURBO).record(30_000, 29_000).record(30_000, 29_000).model).toBe(ASR_TURBO);
  });
  it('한 번 내리면 다시 올리지 않는다', () => {
    let p = AsrPace.start(ASR_TURBO).record(30_000, 29_000).record(30_000, 29_000).record(30_000, 29_000);
    for (let i = 0; i < 5; i += 1) p = p.record(30_000, 1000);
    expect(p.model).toBe(ASR_SMALL);
  });
});
