/**
 * DB 탭의 SQL 스크립트 탭들(값 객체, 불변). 연결마다 하나씩 갖고, 화면이 localStorage 에 JSON 으로 저장한다.
 * 탭 목록·활성 탭·이름 규칙·예전 단일 SQL 이어받기만 정한다(편집기·저장소는 모른다).
 */

/** 스크립트 하나의 글 길이 한도(예전 단일 SQL 저장 한도와 같다) */
export const SCRIPT_TEXT_MAX = 200_000;
/** 연결 하나에 둘 수 있는 탭 수(localStorage 가 가득 차지 않게) */
export const SCRIPT_TABS_MAX = 20;
export const SCRIPT_NAME_MAX = 40;

const ID_FORM = /^s(\d+)$/;

export interface ScriptTab {
  /** 편집기 상태를 구분하는 값(`s1`, `s2`…). 한 연결 안에서 겹치지 않고, 닫은 탭의 id 는 다시 쓰지 않는다 */
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

/** 줄바꿈·탭·연속 공백은 공백 하나로, 앞뒤 공백은 없애고, 최대 길이까지만. 비면 '' */
function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, SCRIPT_NAME_MAX).trimEnd();
}

/** 쓰고 있지 않은 가장 작은 번호의 `Script N` */
function freeName(used: readonly string[]): string {
  const taken = new Set(used.map((n) => n.toLowerCase()));
  let n = 1;
  while (taken.has(`script ${n}`)) n += 1;
  return `Script ${n}`;
}

export class DbScripts {
  private constructor(
    private readonly list: readonly ScriptTab[],
    private readonly activeId: string,
    /** 다음 새 탭 id 의 번호 */
    private readonly nextNo: number,
  ) {}

  /** 탭 하나(Script 1). legacySql 은 예전에 연결당 하나만 저장하던 SQL — 있으면 이 탭의 글이 된다 */
  static initial(legacySql: string | null = null): DbScripts {
    return new DbScripts([{ id: 's1', name: 'Script 1', text: (legacySql ?? '').slice(0, SCRIPT_TEXT_MAX) }], 's1', 2);
  }

  /**
   * 저장해 둔 JSON 에서 되살린다. 저장한 값이 없거나 쓸 탭이 하나도 없으면 예전 SQL 로 첫 탭을 만든다(마이그레이션).
   * 깨진 탭은 버리고, 한도를 넘는 탭·글은 자른다.
   */
  static parse(json: string | null, legacySql: string | null): DbScripts {
    let raw: unknown = null;
    try {
      raw = json === null ? null : JSON.parse(json);
    } catch {
      raw = null;
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DbScripts.initial(legacySql);
    const o = raw as Readonly<Record<string, unknown>>;
    const rawTabs = o['tabs'];
    if (!Array.isArray(rawTabs)) return DbScripts.initial(legacySql);
    const tabs: ScriptTab[] = [];
    let top = 0;
    for (const e of rawTabs as unknown[]) {
      if (tabs.length >= SCRIPT_TABS_MAX) break;
      if (typeof e !== 'object' || e === null) continue;
      const t = e as Readonly<Record<string, unknown>>;
      const id = t['id'];
      const name = t['name'];
      const text = t['text'];
      if (typeof id !== 'string' || !ID_FORM.test(id) || typeof name !== 'string' || typeof text !== 'string') continue;
      if (tabs.some((x) => x.id === id)) continue;
      tabs.push({ id, name: cleanName(name) || freeName(tabs.map((x) => x.name)), text: text.slice(0, SCRIPT_TEXT_MAX) });
      top = Math.max(top, Number(ID_FORM.exec(id)![1]));
    }
    if (tabs.length === 0) return DbScripts.initial(legacySql);
    const active = typeof o['active'] === 'string' && tabs.some((t) => t.id === o['active']) ? (o['active'] as string) : tabs[0]!.id;
    const next = typeof o['next'] === 'number' && Number.isFinite(o['next']) ? o['next'] : 0;
    return new DbScripts(tabs, active, Math.max(next, top + 1));
  }

  tabs(): readonly ScriptTab[] {
    return this.list;
  }

  active(): ScriptTab {
    return this.list.find((t) => t.id === this.activeId) ?? this.list[0]!;
  }

  isFull(): boolean {
    return this.list.length >= SCRIPT_TABS_MAX;
  }

  /** 활성 탭의 글을 바꾼다 */
  withText(text: string): DbScripts {
    const clipped = text.slice(0, SCRIPT_TEXT_MAX);
    return new DbScripts(this.list.map((t) => (t.id === this.activeId ? { ...t, text: clipped } : t)), this.activeId, this.nextNo);
  }

  /** 이 탭을 활성으로 한다. 없는 id 는 무시 */
  select(id: string): DbScripts {
    if (id === this.activeId || !this.list.some((t) => t.id === id)) return this;
    return new DbScripts(this.list, id, this.nextNo);
  }

  /** 빈 탭을 맨 뒤에 더하고 활성으로 한다. 한도에 찼으면 그대로 */
  add(): DbScripts {
    if (this.isFull()) return this;
    const tab: ScriptTab = { id: `s${this.nextNo}`, name: freeName(this.list.map((t) => t.name)), text: '' };
    return new DbScripts([...this.list, tab], tab.id, this.nextNo + 1);
  }

  /** 이름을 바꾼다. 빈 이름·다른 탭이 쓰는 이름(대소문자 무시)·없는 탭이면 거절하고 같은 객체를 돌려준다 */
  rename(id: string, name: string): DbScripts {
    const next = cleanName(name);
    if (next === '' || !this.list.some((t) => t.id === id)) return this;
    if (this.list.some((t) => t.id !== id && t.name.toLowerCase() === next.toLowerCase())) return this;
    return new DbScripts(this.list.map((t) => (t.id === id ? { ...t, name: next } : t)), this.activeId, this.nextNo);
  }

  /**
   * 탭을 닫는다. 활성 탭이면 오른쪽(없으면 왼쪽) 탭이 활성이 된다.
   * 마지막 하나를 닫으면 빈 Script 1 탭이 새로 생긴다(편집기가 비는 일이 없게).
   */
  close(id: string): DbScripts {
    const at = this.list.findIndex((t) => t.id === id);
    if (at < 0) return this;
    if (this.list.length === 1) return new DbScripts([{ id: `s${this.nextNo}`, name: 'Script 1', text: '' }], `s${this.nextNo}`, this.nextNo + 1);
    const rest = this.list.filter((t) => t.id !== id);
    const active = id === this.activeId ? rest[Math.min(at, rest.length - 1)]!.id : this.activeId;
    return new DbScripts(rest, active, this.nextNo);
  }

  toJSON(): { readonly active: string; readonly next: number; readonly tabs: readonly ScriptTab[] } {
    return { active: this.activeId, next: this.nextNo, tabs: this.list };
  }
}
