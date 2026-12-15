# 변경 이력

## 2026-12-15 바탕화면 델피: 테마·대표 캐릭터 반영, 끌어서 옮기기

- 바탕화면 델피가 캐릭터 테마를 바꿔도 항상 카페 지배인으로 나오던 문제를 고쳤다. 원인은 `renderer/pet.ts` 가 테마(`cafe`)와 역할(`intake`)을 코드에 고정해 둔 것이었다. 이제 main 이 설정의 `characterSet` 과 새 설정 `deskPetRoles` 를 `PetView` 로 밀어 주고, 설정에서 바꾸면 바로 반영된다.
- 설정에 `deskPetRoles`(테마 id → 역할 id)를 추가했다. 설정 화면의 Character theme 아래 "Desktop character" 에서 테마마다 고른다. 안 고른 테마는 지배인 자리(`intake`)다. 모르는 테마·이상한 역할은 저장할 때 버린다.
- 마우스로 델피를 끌 수 있다. 4px 이상 움직이면 끌기, 그보다 작으면 클릭으로 본다(`shared/pet-drag.ts`). 끌려가는 동안과 놓은 뒤 약 1.5초는 찡그린(걱정 표정+땀방울, `stuck`) 모습이고, 그 뒤 다시 돌아다닌다. 놓는 신호를 놓쳐도 60초 뒤에는 스스로 놓는다.
- 끄는 동안의 위치는 renderer 가 아니라 main 이 커서 좌표(`screen.getCursorScreenPoint`)를 읽어 따라간다(창이 커서보다 늦어도 놓치지 않게).
- 시험: `desk-pet.spec`(끌기·놓기·보정·무시·시간 제한), `pet-drag.spec`, `settings.spec`(deskPetRoles). `yarn typecheck` 오류 0, `yarn test` 535개 파일 6573개 통과(16개 건너뜀).
- 아직 안 한 것: 클릭하면 열리는 간단한 허가·대화 창, 우클릭 할 일·메모(메모 탭), 우클릭 탭 조작. 설계는 `docs/design/desk-pet-upgrade.md`.
- 직접 눈으로 확인하지 못한 것: 실제 화면에서 끌기·찡그림 모습(Electron 창을 띄워 보지 않았다). 투명 창에서 마우스 놓기 신호가 창 밖에서도 오는지는 실행해 봐야 안다.
