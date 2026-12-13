/** 코드 글을 / 바로 뒤에서 나눈다. 표 칸에서 긴 경로가 폴더 단위로만 줄을 바꾸게 사이에 <wbr> 를 둔다. */
export function slashParts(text: string): string[] {
  return text.split(/(?<=\/)(?=.)/);
}
