import { describe, expect, it } from 'vitest';
import { ActivitySampleDto } from './activity-sample.js';

const on = { titles: true, excluded: [] as string[] };
const from = (app: string, title: string, opts = on) => ActivitySampleDto.from({ app, title }, opts);

describe('하루 기억 가리기', () => {
  it('시크릿·InPrivate·Incognito·Private Browsing 창은 제목을 버리고 앱만', () => {
    expect(from('chrome', '은행 - Chrome - 시크릿')).toEqual({ app: 'Chrome', title: '' });
    expect(from('msedge', 'abc - [InPrivate] - Microsoft Edge')).toEqual({ app: 'Edge', title: '' });
    expect(from('chrome', 'x (Incognito)')).toEqual({ app: 'Chrome', title: '' });
    expect(from('firefox', 'y — Mozilla Firefox Private Browsing')).toEqual({ app: 'Firefox', title: '' });
  });
  it('비밀번호 관리자는 기록하지 않는다', () => {
    for (const app of ['1Password', 'Bitwarden.exe', 'KeePass', 'KeePassXC', 'LastPass', 'Keychain Access', '키체인 접근']) expect(from(app, 'vault')).toBeNull();
  });
  it('제외 앱은 기록하지 않는다(대소문자·.exe 무시)', () => {
    expect(from('KakaoTalk.exe', '대화', { titles: true, excluded: ['kakaotalk'] })).toBeNull();
    expect(from('Slack', '#dev', { titles: true, excluded: ['kakaotalk'] })).not.toBeNull();
  });
  it('rauha 자신은 기록하지 않는다', () => {
    expect(from('rauha.exe', 'rauha')).toBeNull();
    expect(from('Electron', 'rauha')).toBeNull();
  });
  it('브라우저 꼬리를 뗀다', () => {
    expect(from('chrome', '결제 설계 v2 - Confluence - Google Chrome')?.title).toBe('결제 설계 v2 - Confluence');
    expect(from('firefox', 'MDN — Mozilla Firefox')?.title).toBe('MDN');
    expect(from('msedge', 'Jira - 개인 - Microsoft​ Edge')?.title).toBe('Jira - 개인');
    expect(from('msedge', 'Jira - Microsoft Edge')?.title).toBe('Jira');
  });
  it('비밀처럼 보이는 글은 가린다', () => {
    expect(from('Code', 'token=ghp_abcdefghijklmnopqrstuvwxyz123456 - rauha')?.title).not.toContain('ghp_');
  });
  it('제목은 120자로 자른다', () => {
    expect([...(from('notepad', '가'.repeat(300))?.title ?? '')].length).toBe(120);
  });
  it('제목 끄기면 앱만', () => {
    expect(from('Slack', '#payment-dev', { titles: false, excluded: [] })).toEqual({ app: 'Slack', title: '' });
  });
  it('앱 이름 정규화', () => {
    expect(from('chrome.exe', 'a')?.app).toBe('Chrome');
    expect(from('Code.exe', 'a')?.app).toBe('VS Code');
    expect(from('ms-teams', 'a')?.app).toBe('Teams');
    expect(from('slack', 'a')?.app).toBe('Slack');
    expect(from('Notepad.exe', 'a')?.app).toBe('Notepad');
  });
  it('모양이 틀리면 null', () => {
    expect(ActivitySampleDto.from(null, on)).toBeNull();
    expect(ActivitySampleDto.from({ app: '', title: 'x' }, on)).toBeNull();
    expect(ActivitySampleDto.from({ app: 3, title: 'x' }, on)).toBeNull();
  });
});
