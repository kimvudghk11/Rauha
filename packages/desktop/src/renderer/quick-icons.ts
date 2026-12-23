import { icon } from './dom.js';

/** 델피 옆 작은 대화창의 아이콘. rauha 창의 탭 막대와 같은 24×24 선 아이콘(lucide 모양)이다. 모양은 quick.css 의 .qi */
const GLYPHS = {
  pin: 'M12 17v5 M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
  close: 'M18 6L6 18 M6 6l12 12',
  more: 'M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2 M19 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2 M5 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2',
  expand: 'M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7',
  minimize: 'M5 12h14',
  restore: 'M5 5h14v14H5z',
  plus: 'M5 12h14 M12 5v14',
  pencil: 'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  external: 'M7 7h10v10 M7 17L17 7',
  send: 'm5 12 7-7 7 7 M12 19V5',
  arrowRight: 'M5 12h14 M12 5l7 7-7 7',
  chevronDown: 'm6 9 6 6 6-6',
} as const;

export type Glyph = keyof typeof GLYPHS;

export function glyph(name: Glyph): SVGSVGElement {
  const svg = icon(GLYPHS[name]);
  svg.classList.add('qi');
  return svg;
}
