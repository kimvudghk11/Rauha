/** 탭이 생기기 전에 온 출력을 id 마다 담는 상한(글자) */
export const EARLY_CAP = 256 * 1024;

/**
 * 터미널 출력이 탭 만들기보다 먼저 올 수 있어 잠깐 담아 둔다.
 * 닫은 탭·탭 없이 끝난 id 의 출력은 꺼낼 곳이 없어서 담지 않는다(담으면 앱이 꺼질 때까지 남았다).
 */
export class EarlyOutput {
  private constructor(
    private readonly held: Map<string, string[]>,
    private readonly gone: Set<string>,
  ) {}

  static start(): EarlyOutput {
    return new EarlyOutput(new Map(), new Set());
  }

  get size(): number {
    return this.held.size;
  }

  hold(id: string, data: string): void {
    if (this.gone.has(id)) return;
    const list = this.held.get(id) ?? [];
    if (list.reduce((n, s) => n + s.length, 0) < EARLY_CAP) list.push(data);
    this.held.set(id, list);
  }

  /** 탭이 생겼다: 담아 둔 출력을 한 번 내준다 */
  take(id: string): string[] {
    const list = this.held.get(id) ?? [];
    this.held.delete(id);
    return list;
  }

  /** 탭을 닫았다: 그 뒤에 오는 출력은 버린다 */
  closed(id: string): void {
    this.held.delete(id);
    this.gone.add(id);
  }

  /** 탭 없이 끝났다: 담아 둔 것도 버린다 */
  ended(id: string): void {
    this.closed(id);
  }
}
