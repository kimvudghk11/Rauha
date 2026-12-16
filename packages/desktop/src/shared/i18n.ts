import { KO } from './i18n-ko.js';

/** 화면 언어. 새로 설치하면 영어(예전과 같다) */
export const LOCALES = ['en', 'ko'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** 설정 파일이나 화면에서 온 값을 언어로 바꾼다. 모르는 값은 기본(영어)이다. */
export const parseLocale = (v: unknown): Locale => (LOCALES as readonly unknown[]).includes(v) ? (v as Locale) : DEFAULT_LOCALE;

/** 선택 칸에 보일 이름. 언어 이름은 어느 화면 언어에서도 그 언어로 쓴다 */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { en: 'English', ko: '한국어' };

let current: Locale = DEFAULT_LOCALE;
export const setLocale = (locale: Locale): void => {
  current = locale;
};
export const getLocale = (): Locale => current;

/**
 * 화면 글을 지금 언어로 바꾼다. 영어 원문이 곧 키라서 사전에 없는 글은 영어 그대로 보인다(번역이 빠져도 화면이 비지 않는다).
 * `{이름}` 자리는 vars 로 채운다(번역 쪽 어순이 달라도 값 자리를 옮길 수 있게).
 */
export function t(source: string, vars?: Readonly<Record<string, string | number>>): string {
  const text = current === 'ko' && Object.hasOwn(KO, source) ? KO[source]! : source;
  if (vars === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : whole));
}
