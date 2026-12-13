import { MEMBER_ROLES } from '@rauha/core/jobs';
import { describe, expect, it } from 'vitest';
import { ROLE_LABEL } from './role-labels.js';

describe('ROLE_LABEL', () => {
  it('영어 화면에 보이는 팀원 이름·단계 이름에는 한국어가 없다(2026-12-13 실측: 진행 줄에 "접수", 말풍선에 "팀장")', () => {
    for (const role of MEMBER_ROLES) {
      const label = ROLE_LABEL[role];
      expect(label.name, role).not.toMatch(/[가-힣]/);
      expect(label.stage ?? '', role).not.toMatch(/[가-힣]/);
    }
  });
});
