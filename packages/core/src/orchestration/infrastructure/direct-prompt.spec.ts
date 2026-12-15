import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const direct = readFileSync(resolve(__dirname, '../../../../../prompts/direct.md'), 'utf8');

describe('메인 채팅(지배인) 프롬프트', () => {
  it('답은 마지막 메시지에 한 번만 쓰고, 도구 사이에 답 초안을 먼저 쓰지 않게 한다(실측: 블로그 글 4,520자가 두 번 출력됐다)', () => {
    expect(direct).toMatch(/last message is the reply/i);
    expect(direct).toMatch(/write it once/i);
    expect(direct).toMatch(/never draft the reply there/i);
    expect(direct).not.toMatch(/`answer`/);
  });

  it('팀원이 끝낸 글(문서·블로그)은 다시 쓰거나 줄이지 않고 그대로 답에 옮기게 한다', () => {
    expect(direct).toMatch(/finished (text|document|post)/i);
    expect(direct).toMatch(/as it is|verbatim|unchanged/i);
  });

  it('"라우하에 저장"은 프로젝트 파일이 아니라 rauha 도구로 하게 하되, 도구 설명과 겹치는 설명은 되풀이하지 않는다', () => {
    expect(direct).toMatch(/라우하에 저장/);
    expect(direct).toMatch(/remember or keep_rule, not a file in the project/);
    expect(direct).not.toContain('todo_list reads the todo tab');
  });

  it('파일은 Write·Edit 로 만들고 고친다: 셸 heredoc 으로 여러 파일을 한 번에 쓰다 깨지면 코드 전부를 두 번 쓴다(2026-12-12 실측: 주문 기능에서 2만 자를 두 번)', () => {
    expect(direct).toContain('Create and change files with Write and Edit');
    expect(direct).toMatch(/heredoc/);
  });

  it('이 폴더에서 확인할 수 있는 건 열어서 확인하고, 안 본 목록·"한계" 칸을 답 끝에 붙이지 않게 한다(2026-12-13 실측: 열 수 있던 main.ts 를 "확인 못 함" 5줄로 남겼다)', () => {
    expect(direct).toMatch(/open it and check it instead of listing it/i);
    expect(direct).toMatch(/no "limits" or "unknowns" section/i);
    expect(direct).toMatch(/one sentence/i);
  });

  it('확인만 하는 질문에서 무언가 돌려 보려면 프로젝트에 파일을 만들지 않는다(2026-12-13 실측: 설명 질문에 zz-probe.spec.ts 를 만들고 rm 허락을 물었다)', () => {
    expect(direct).toMatch(/only checking/i);
    expect(direct).toMatch(/node -e|temp folder/);
    expect(direct).toMatch(/no file in the project/i);
  });

  it('임시 폴더 시험 파일은 지우지 않는다(2026-12-13 실측: 끝의 rm -rf 로 허락 카드가 떴다)', () => {
    expect(direct).toMatch(/leave temp files there/);
  });

  it('없다고 말하기 전에 넓은 패턴으로 한 번 더 찾는다(2026-12-13 실측: Glob "{api,db}/**" 0개로 있는 폴더를 없다고 답했다)', () => {
    expect(direct).toMatch(/does not exist, search once more with a wider pattern/);
  });

  it('git 작성자 정보가 없어 커밋이 실패하면 남의 이름·이메일을 빌려 커밋하지 않고 사용자에게 알린다(2026-12-13 실측: 기록의 작성자를 -c 로 넘겨 커밋했다)', () => {
    expect(direct).toMatch(/user\.name/);
    expect(direct).toMatch(/do not borrow/i);
  });

  it('긴 일에서 턴과 맥락을 아끼게 한다: 서로 기대지 않는 도구 호출은 한 번에, 테스트·빌드 출력은 끝부분만', () => {
    expect(direct).toContain('in one turn');
    expect(direct).toMatch(/tail/);
  });

  it('문서 작업이 검증 작업으로 커지며 세션을 많이 쓴 일을 막는다(2026-12-15 실측: 도구 호출 약 30번·claude -p 시험 약 12번)', () => {
    expect(direct).toContain('one script');
    expect(direct).toContain('--strict-mcp-config');
    expect(direct).toContain('mdfind');
    expect(direct).not.toContain('find /');
    expect(direct).toContain('cut -c');
    expect(direct).toMatch(/tell the user it will cost more and ask/);
    expect(direct).toMatch(/check that the file exists/);
    expect(direct).toMatch(/hand the whole batch to one team member/);
  });
});
