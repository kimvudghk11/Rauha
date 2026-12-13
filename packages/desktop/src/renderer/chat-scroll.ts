/** 맨 아래에서 이만큼(px) 안이면 맨 아래에 붙어 있다고 본다 */
const NEAR_BOTTOM = 40;
/** 긴 답의 시작으로 올릴 때 위에 남기는 틈(px): 누가 답했는지 줄이 보이게 */
export const ANSWER_GAP = 12;

/**
 * 채팅 스크롤 위치 기억. 탭을 바꾸면 채팅 화면이 DOM에서 떨어졌다 붙으며 스크롤이 맨 위(0)로 돌아가서,
 * 떨어지기 전 자리를 기억해 두었다가 돌아올 때 되돌린다. 맨 아래에 있었으면 그사이 늘어난 내용까지 맨 아래로 간다.
 */
export class ChatScroll {
  private constructor(
    private top: number,
    private atBottom: boolean,
  ) {}

  static start(): ChatScroll {
    return new ChatScroll(0, true);
  }

  get pinned(): boolean {
    return this.atBottom;
  }

  /** 사용자가 스크롤할 때마다 지금 자리를 기억한다 */
  observe(at: { readonly top: number; readonly client: number; readonly height: number }): void {
    this.top = at.top;
    this.atBottom = at.height - at.client - at.top <= NEAR_BOTTOM;
  }

  /**
   * 새 답을 붙였을 때 갈 scrollTop. 맨 아래를 따라가던 중이 아니면 null(읽던 자리 그대로).
   * 답이 화면보다 길면 맨 아래로 내리면 결론·꼬리부터 보여서, 답의 시작이 위에 오게 한다.
   */
  answerTop(at: { readonly top: number; readonly size: number; readonly client: number; readonly height: number }): number | null {
    if (!this.atBottom) return null;
    const bottom = Math.max(0, at.height - at.client);
    return at.size > at.client - ANSWER_GAP ? Math.min(bottom, Math.max(0, at.top - ANSWER_GAP)) : bottom;
  }

  /** 다시 보일 때 돌아갈 scrollTop */
  restoreTop(size: { readonly client: number; readonly height: number }): number {
    return this.atBottom ? Math.max(0, size.height - size.client) : this.top;
  }
}
