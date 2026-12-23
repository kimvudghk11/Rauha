/** 델피 옆 작은 대화창에서 친 글: 팀에 보낼 글 또는 대화창에 보일 안내 */
export type QuickInput = { readonly kind: 'send'; readonly text: string } | { readonly kind: 'notice'; readonly text: string };

/**
 * `/이름 …` 은 Claude Code 명령 파일로 펼쳐 보내고(lookup), 파일이 없으면 모델에 보내지 않고 안내한다.
 * 앱 명령(/clear·탭 열기 등)은 rauha 창에서만 돼서 여기서는 안내만 한다. `//`로 시작하면 한 칸 떼고 글 그대로 보낸다.
 */
export function quickInput(raw: string, lookup: (name: string, args: string) => string | null): QuickInput {
  const text = raw.trim();
  if (!text.startsWith('/')) return { kind: 'send', text };
  if (text.startsWith('//')) return { kind: 'send', text: text.slice(1) };
  const name = text.slice(1).split(/\s+/)[0] ?? '';
  const expanded = lookup(name, text.slice(1 + name.length).trim());
  if (expanded !== null && expanded !== '') return { kind: 'send', text: expanded };
  return { kind: 'notice', text: `/${name} 은(는) 이 창에서 못 써요. rauha 창에서 쓰거나, 글 그대로 보내려면 // 로 시작하세요.` };
}
