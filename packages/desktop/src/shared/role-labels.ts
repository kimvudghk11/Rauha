import type { MemberRole } from '@rauha/core/jobs';

/** 화면에 보이는 팀원 이름과 진행 단계 이름. 앱 화면이 영어라 핵심(ROLE_INFO, CLI 는 한국어)과 따로 둔다. */
export interface RoleLabel {
  readonly name: string;
  readonly stage: string | null;
}

const l = (name: string, stage: string | null): RoleLabel => ({ name, stage });

/** 역할이 늘면 여기 빠진 것을 타입 검사가 잡는다(영어 화면에 한국어 이름이 새어 나오지 않게) */
export const ROLE_LABEL: Readonly<Record<MemberRole, RoleLabel>> = {
  intake: l('Lead', 'Intake'),
  tester: l('Tester', 'Test'),
  implementer: l('Implementer', 'Build'),
  reviewer: l('Reviewer', 'Review'),
  router: l('Router', null),
  answerer: l('Answerer', null),
  surveyor: l('Repo surveyor', 'Survey'),
  writer: l('Writer', 'Docs'),
  designer: l('Designer', 'Design'),
  operator: l('Operator', 'Ops'),
  debugger: l('Debugger', 'Diagnose'),
  riskchecker: l('Risk checker', 'Risk check'),
  planner: l('Planner', 'Plan'),
  chief: l('Department head', 'Head'),
  bm: l('Business model', 'Business model'),
  marketer: l('Marketer', 'Marketing'),
  growth: l('Growth', 'Growth'),
  uxdesigner: l('UX designer', 'UX'),
  brand: l('Brand', 'Brand'),
  securitychecker: l('Security checker', 'Security'),
  releaser: l('Releaser', 'Release'),
  splitter: l('Repo splitter', 'Split'),
  publisher: l('Git member', 'Commit · PR'),
  pm: l('PM', 'PM'),
  accountant: l('Accountant', 'Accounting'),
  finops: l('Cloud cost', 'Cost'),
  analyst: l('Data analyst', 'Analysis'),
  dataengineer: l('Data engineer', 'Data'),
  legal: l('Legal', 'Legal'),
  support: l('Customer support', 'Support'),
  voc: l('Customer voice', 'VoC'),
  sales: l('Sales', 'Sales'),
  recruiter: l('Recruiting · HR', 'HR'),
  qa: l('QA', 'QA'),
  frontend: l('Frontend expert', 'Frontend'),
  backend: l('Backend expert', 'Backend'),
  ios: l('iOS expert', 'iOS'),
  android: l('Android expert', 'Android'),
  crossplatform: l('Cross-platform expert', 'App'),
  content: l('Content marketing', 'Content'),
  performance: l('Performance marketing', 'Ads'),
  pr: l('PR · Community', 'PR'),
  copywriter: l('Copywriter', 'Copy'),
  video: l('Video producer', 'Video'),
  productdesigner: l('Product designer', 'Product design'),
  graphic: l('Graphic designer', 'Graphic'),
  md: l('Merchandiser', 'MD'),
  ecommerce: l('E-commerce ops', 'Commerce'),
  logistics: l('Logistics', 'Logistics'),
  direct: l('Claude', null),
};
