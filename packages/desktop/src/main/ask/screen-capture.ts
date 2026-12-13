import { execFile } from 'node:child_process';
import { desktopCapturer, screen, systemPreferences } from 'electron';
import { MAX_IMAGE_BYTES } from '../../shared/image-attach.js';
import { type CaptureOutcome, fitCapture } from '../../shared/screen-ask.js';

/** 찍을 화면 소스: 그 디스플레이 것. display_id 가 비어 오는 환경(일부 리눅스·맥)에서 소스가 하나뿐이면 그것 */
export function pickScreenSource<T extends { readonly display_id: string }>(sources: readonly T[], displayId: number): T | null {
  const same = sources.find((s) => s.display_id === String(displayId));
  if (same !== undefined) return same;
  return sources.length === 1 ? (sources[0] as T) : null;
}

const THUMB_WIDTH = 320;

/**
 * 마우스가 있는 모니터를 한 장 찍는다(단축키를 누른 순간, 질문 창이 뜨기 전에).
 * 긴 변 1920 이하 JPEG(80, 넘치면 60)로 5MB 안에. 맥은 화면 기록 권한이 없으면 denied.
 */
export async function captureCursorDisplay(): Promise<{ outcome: CaptureOutcome; jpeg: Uint8Array | null }> {
  const mac = process.platform === 'darwin';
  if (mac && systemPreferences.getMediaAccessStatus('screen') !== 'granted') return { outcome: { kind: 'denied' }, jpeg: null };
  try {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = fitCapture(Math.round(display.size.width * display.scaleFactor), Math.round(display.size.height * display.scaleFactor));
    const source = pickScreenSource(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size }), display.id);
    const image = source?.thumbnail;
    if (image === undefined || image.isEmpty()) return { outcome: { kind: mac ? 'denied' : 'failed' }, jpeg: null };
    let jpeg = image.toJPEG(80);
    if (jpeg.length > MAX_IMAGE_BYTES) jpeg = image.toJPEG(60);
    if (jpeg.length > MAX_IMAGE_BYTES) return { outcome: { kind: 'failed' }, jpeg: null };
    const thumb = image.resize({ width: THUMB_WIDTH }).toDataURL();
    return { outcome: { kind: 'ok', thumb }, jpeg: new Uint8Array(jpeg) };
  } catch {
    return { outcome: { kind: 'failed' }, jpeg: null };
  }
}

/** 맥: 시스템 설정의 화면 기록 권한 칸을 연다(고정 주소만, 다른 OS 는 아무 일 없음) */
export function openScreenPermissionSettings(): void {
  if (process.platform !== 'darwin') return;
  execFile('open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'], () => undefined);
}
