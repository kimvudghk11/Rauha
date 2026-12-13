/** 한국어 정확도가 좋은 큰 모델(먼저 쓴다) */
export const ASR_TURBO = 'onnx-community/whisper-large-v3-turbo';
/** 노트북이 못 따라올 때 내리는 작은 모델 */
export const ASR_SMALL = 'onnx-community/whisper-small';

const SAMPLE_CHUNKS = 3;
const MAX_RATIO = 0.7;

/**
 * 받아쓰기 모델 고르기: 처음 3조각의 처리 시간이 조각 길이의 70%를 넘으면 작은 모델로 내린다
 * (회의 앱이 끊기지 않게, 받아쓰기가 밀리지 않게). 한 번 내리면 그 회의 동안은 다시 올리지 않는다.
 */
export class AsrPace {
  private constructor(
    readonly model: string,
    private readonly ratios: readonly number[],
  ) {}

  static start(model: string): AsrPace {
    return new AsrPace(model, []);
  }

  record(chunkMs: number, tookMs: number): AsrPace {
    if (this.model === ASR_SMALL || this.ratios.length >= SAMPLE_CHUNKS || chunkMs <= 0) return this;
    const ratios = [...this.ratios, tookMs / chunkMs];
    if (ratios.length < SAMPLE_CHUNKS) return new AsrPace(this.model, ratios);
    const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    return new AsrPace(avg > MAX_RATIO ? ASR_SMALL : this.model, ratios);
  }
}
