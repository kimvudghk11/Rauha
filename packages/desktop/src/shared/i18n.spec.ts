import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, getLocale, LOCALES, parseLocale, setLocale, t } from './i18n.js';
import { KO } from './i18n-ko.js';
import { DEFAULT_SETTINGS, parseSettings, updateSettings } from './settings.js';

afterEach(() => setLocale(DEFAULT_LOCALE));

describe('parseLocale', () => {
  it('아는 언어만 받고 모르는 값은 영어로 돌린다', () => {
    expect(parseLocale('ko')).toBe('ko');
    expect(parseLocale('en')).toBe('en');
    expect(parseLocale('ja')).toBe('en');
    expect(parseLocale(null)).toBe('en');
    expect(parseLocale(1)).toBe('en');
  });
});

describe('t', () => {
  it('영어일 때는 원문 그대로 쓴다', () => {
    expect(t('Settings')).toBe('Settings');
  });

  it('한국어일 때는 사전의 번역으로 바꾼다', () => {
    setLocale('ko');
    expect(getLocale()).toBe('ko');
    expect(t('Settings')).toBe('설정');
  });

  it('사전에 없는 글은 한국어에서도 영어 그대로 보인다', () => {
    setLocale('ko');
    expect(t('A sentence nobody translated')).toBe('A sentence nobody translated');
  });

  it('Object 기본 속성 이름은 번역으로 착각하지 않는다', () => {
    setLocale('ko');
    expect(t('constructor')).toBe('constructor');
  });

  it('{이름} 자리를 값으로 채운다(없는 이름은 그대로 둔다)', () => {
    expect(t('Current version {version}', { version: '0.3.38' })).toBe('Current version 0.3.38');
    setLocale('ko');
    expect(t('Current version {version}', { version: '0.3.38' })).toBe('현재 버전 0.3.38');
    expect(t('Current version {version}', {})).toBe('현재 버전 {version}');
  });

  it('번역에 쓴 {이름} 자리는 영어 원문의 자리와 같다', () => {
    const slots = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const [source, ko] of Object.entries(KO)) expect(slots(ko), source).toEqual(slots(source));
  });

  it('번역이 빈 글이 아니다', () => {
    for (const [source, ko] of Object.entries(KO)) expect(ko.trim(), source).not.toBe('');
  });
});

describe('언어 설정(language)', () => {
  it('새로 설치하면 영어이고, 지원하는 언어 목록에 든다', () => {
    expect(DEFAULT_SETTINGS.language).toBe('en');
    expect(LOCALES).toContain(DEFAULT_SETTINGS.language);
  });

  it('설정 파일의 언어를 읽고 이상한 값은 영어로 돌린다', () => {
    expect(parseSettings({ language: 'ko' }).language).toBe('ko');
    expect(parseSettings({ language: 'xx' }).language).toBe('en');
    expect(parseSettings({}).language).toBe('en');
  });

  it('언어만 바꿔도 나머지 설정은 그대로다', () => {
    const next = updateSettings({ ...DEFAULT_SETTINGS, concurrency: 5 }, { language: 'ko' });
    expect(next.language).toBe('ko');
    expect(next.concurrency).toBe(5);
  });
});
