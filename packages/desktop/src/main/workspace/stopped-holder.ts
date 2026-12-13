/**
 * 멈춤을 누르면 작업판은 바로 "끝남"이 되지만, 그 작업이 쥔 원래 폴더 자리는 SDK 가 실제로 그만두고 정리를 마친 뒤에야 풀린다.
 * 그 사이에 온 새 일이 "두 번째 작업"으로 보여 worktree 로 가지 않게, 멈춘 작업이 자리를 놓을 때까지 잠깐 기다린다.
 * (멈춘 작업을 무시하고 바로 원래 폴더를 주면 그 작업의 마지막 도구 호출과 겹쳐 쓸 수 있다)
 */
export class ReleaseWaits {
  private readonly pending = new Map<string, { promise: Promise<void>; resolve: () => void }>();

  private constructor() {}

  static create(): ReleaseWaits {
    return new ReleaseWaits();
  }

  /** 작업이 자리를 잡았다 */
  hold(jobId: string): void {
    if (this.pending.has(jobId)) return;
    let resolve: () => void = () => undefined;
    const promise = new Promise<void>((r) => (resolve = r));
    this.pending.set(jobId, { promise, resolve });
  }

  /** 작업이 자리를 놓았다 */
  left(jobId: string): void {
    this.pending.get(jobId)?.resolve();
    this.pending.delete(jobId);
  }

  /** holder 가 판에서 이미 끝난(멈춘) 작업이면 자리를 놓을 때까지, 길어도 ms 만큼 기다린다 */
  async untilStoppedLeaves(holder: string | null, isOver: (jobId: string) => boolean, ms: number): Promise<void> {
    if (holder === null || !isOver(holder)) return;
    const waiting = this.pending.get(holder);
    if (waiting === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([waiting.promise, new Promise<void>((r) => (timer = setTimeout(r, ms)))]);
    clearTimeout(timer);
  }
}
