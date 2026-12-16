/**
 * 영어 원문 → 한국어. 키는 화면에 쓰는 영어 글 그대로다(t() 가 찾는다).
 * 여기 없는 글은 영어로 보인다. 지금은 설정·첫 실행·로그인 칸만 옮겼고 나머지 화면은 하나씩 늘린다.
 */
export const KO: Readonly<Record<string, string>> = {
  // 로그인 칸
  'Log in to Claude': 'Claude에 로그인',
  'Log in again': '다시 로그인',
  'Check again': '다시 확인',
  Cancel: '취소',

  // 설정: 머리·칸 이름
  Settings: '설정',
  'Settings sections': '설정 칸 목록',
  'Account · Limits': '계정 · 한도',
  'Work folder': '작업 폴더',
  Editor: '편집기',
  Notifications: '알림',
  'New version': '새 버전',
  Display: '화면',
  'Screen ask': '화면 보고 묻기',
  'Day memory': '하루 기억',
  Permissions: '권한',
  Analysis: '분석',
  'Claude Code setup': 'Claude Code 설정',
  Models: '모델',
  'Your style': '내 스타일',
  'Character theme': '캐릭터 테마',
  'Connectors, MCP & plugins': '커넥터 · MCP · 플러그인',
  'Team settings': '팀 설정',
  'Data storage': '데이터 저장',
  Help: '도움말',
  Language: '언어',

  // 설정: 언어
  'Display language': '화면 언어',
  'Changes this screen right away. The other screens switch to the new language the next time you open the app, and screens not translated yet stay in English.':
    '이 화면은 바로 바뀝니다. 다른 화면은 앱을 다시 열 때 바뀌고, 아직 번역하지 않은 화면은 영어로 보입니다.',

  // 설정: 오류
  'Could not load settings: {message}': '설정을 불러오지 못했어요: {message}',

  // 설정: 계정·한도
  'Follow folder rules': '폴더 규칙에 따름',
  'Session (5h)': '세션 (5시간)',
  'This week': '이번 주',
  'Not read yet': '아직 못 읽음',
  'Resets {time}': '{time} 초기화',
  'Today {time}': '오늘 {time}',
  'Account to use': '쓸 계정',
  'One account is one Claude Code config folder. You log in in the browser; tokens are never read.': '계정 하나는 Claude Code 설정 폴더 하나입니다. 로그인은 브라우저에서 하고, 토큰은 읽지 않습니다.',

  // 설정: 작업 폴더
  Change: '바꾸기',
  'Not chosen yet': '아직 고르지 않음',
  'Allow work in this folder?': '이 폴더에서 일해도 될까요?',
  Allow: '허락',
  'Teammates can read and edit files inside. Risky actions still ask each time.': '팀원이 안의 파일을 읽고 고칠 수 있습니다. 위험한 동작은 그때마다 묻습니다.',

  // 설정: 편집기
  'Auto save': '자동 저장',
  'Saves open files in the Repo tab for you. Read-only files and secret files are never saved, and a file that changed on disk is left for you to decide.':
    '레포 탭에서 열린 파일을 대신 저장합니다. 읽기 전용 파일과 비밀 파일은 저장하지 않고, 디스크에서 바뀐 파일은 직접 정하도록 남겨 둡니다.',

  // 설정: 알림
  'When I need to allow or choose': '내가 허락하거나 골라야 할 때',
  'When a job finishes or stops on its own': '작업이 끝나거나 스스로 멈출 때',
  'When a limit reaches 90% and when it runs out': '한도가 90%에 닿을 때와 다 쓸 때',
  'When a job moves to the next step (off by default)': '작업이 다음 단계로 넘어갈 때 (기본 꺼짐)',

  // 설정: 새 버전
  'Check for updates': '업데이트 확인',
  'Update now': '지금 업데이트',
  'Current version {version}': '현재 버전 {version}',
  'Check automatically (every 6 hours)': '자동으로 확인 (6시간마다)',

  // 설정: 화면
  'Agents (list + conversation)': '에이전트 (목록 + 대화)',
  'Side by side (A)': '나란히 (A)',
  'Stacked (B)': '위아래 (B)',
  'Chat layout': '채팅 배치',
  'When the window is narrow, the layout switches to stacked or main-only automatically.': '창이 좁으면 배치가 위아래나 본 화면만으로 자동으로 바뀝니다.',

  // 설정: 화면 보고 묻기
  'Ask about my screen with a shortcut': '단축키로 내 화면에 대해 묻기',
  'Shortcut (e.g. CommandOrControl+Shift+Space)': '단축키 (예: CommandOrControl+Shift+Space)',
  'Pressing the shortcut takes one picture of the screen under your mouse and opens a small question box. You see the picture before sending and can remove it. It is deleted when the answer is done.':
    '단축키를 누르면 마우스가 있는 화면을 한 장 찍고 작은 질문 창을 엽니다. 보내기 전에 그림을 보고 뺄 수 있습니다. 답이 끝나면 그림은 지워집니다.',

  // 설정: 하루 기억
  'One app per line (e.g. KakaoTalk)': '한 줄에 앱 하나 (예: KakaoTalk)',
  "Today's log": '오늘 기록',
  'Nothing recorded today.': '오늘 기록된 것이 없습니다.',
  'Clear log': '기록 지우기',
  'Delete all day memory records on this computer?': '이 컴퓨터의 하루 기억 기록을 모두 지울까요?',
  'Deleted.': '지웠습니다.',
  'Open folder': '폴더 열기',
  'Remember the app and window title in front (every 30 s)': '맨 앞 창의 앱과 제목 기억하기 (30초마다)',
  'Keep window titles (off: app names only)': '창 제목도 남기기 (끄면 앱 이름만)',
  'Apps to skip': '기록하지 않을 앱',
  'Kept on this computer for 7 days. No screenshots, keystrokes or web addresses. Private windows keep no title, password managers are skipped. When you ask for a standup or what you did today, rauha adds this log and your meeting notes to your git work.':
    '이 컴퓨터에 7일 동안 보관합니다. 화면 사진, 키 입력, 웹 주소는 남기지 않습니다. 비공개 창은 제목을 남기지 않고, 비밀번호 관리자는 건너뜁니다. 스탠드업이나 오늘 한 일을 물으면 rauha가 이 기록과 회의 메모를 git 작업에 더합니다.',

  // 설정: 권한
  'Protected branches (comma-separated)': '보호 브랜치 (쉼표로 구분)',
  'Jobs running at once (from next launch)': '동시에 도는 작업 수 (다음 실행부터)',

  // 설정: 분석
  'Use analysis steps (research → compare → design/plan)': '분석 단계 쓰기 (조사 → 비교 → 설계·계획)',
  'Used only for requests that ask for causes, risks or approaches. When off, analysis is a single teammate call with no question cards. Applies from the next request.':
    '원인·위험·방법을 묻는 요청에만 씁니다. 끄면 분석은 팀원을 한 번 부르고 질문 카드도 없습니다. 다음 요청부터 적용됩니다.',

  // 설정: Claude Code 설정
  'Follow my ~/.claude/CLAUDE.md (and its @imports)': '내 ~/.claude/CLAUDE.md (와 @import) 따르기',
  'Rules you load into Claude Code, such as a team rules repo imported with @path, apply to rauha too. rauha only reads these files.':
    'Claude Code에 걸어 둔 규칙(@경로로 가져온 팀 규칙 레포 등)이 rauha에도 적용됩니다. rauha는 이 파일을 읽기만 합니다.',

  // 설정: 캐릭터
  'Desktop character': '바탕화면 캐릭터',
  'Desktop character (this concept)': '바탕화면 캐릭터 (이 컨셉)',
  'Chat window profile': '대화창 프로필',
  'Same as desktop character': '바탕화면 캐릭터와 같게',
  'My picture': '내 그림',
  'Upload picture…': '그림 올리기…',
  'Chat window profile (right-click the character)': '대화창 프로필 (캐릭터를 오른쪽 클릭)',
  '{count} concepts. Changing it switches all teammates at once. Characters you picked per teammate in Team settings stay as they are.':
    '컨셉 {count}개. 바꾸면 모든 팀원이 한 번에 바뀝니다. 팀 설정에서 팀원마다 고른 캐릭터는 그대로 둡니다.',

  // 설정: 확장·저장·도움말
  'Open Extensions': '확장 열기',
  'These moved to the Extensions tab (puzzle icon on the left): connect Notion · Confluence · other MCP servers, and install Claude Code plugins.':
    '이 기능은 확장 탭(왼쪽 퍼즐 아이콘)으로 옮겼습니다. Notion · Confluence · 다른 MCP 서버를 연결하고 Claude Code 플러그인을 설치합니다.',
  'Records are stored only on this computer for now (Records tab). Sending summaries to your AWS (S3) will open later.': '지금은 기록을 이 컴퓨터에만 저장합니다 (기록 탭). 요약을 내 AWS(S3)로 보내는 기능은 나중에 열립니다.',
  'Copy diagnostics': '진단 정보 복사',
  'If something goes wrong, press this and paste the copied text to the developer. Emails, home paths and keys are masked. You can also type /진단 in the chat box.':
    '문제가 생기면 이 버튼을 누르고 복사된 글을 개발자에게 붙여 주세요. 이메일, 홈 경로, 키는 가려집니다. 채팅창에 /진단 을 써도 됩니다.',
  'Collecting diagnostics…': '진단 정보를 모으는 중…',
  'Copy the app state as one block': '앱 상태를 한 덩어리로 복사',

  // 첫 실행
  'Remove the old terminal rauha?': '예전 터미널 rauha를 지울까요?',
  'This app replaces it, so the files below will be deleted. Memory, learning notes and chat history are kept.': '이 앱이 대신하므로 아래 파일을 지웁니다. 기억, 학습 노트, 대화 기록은 그대로 둡니다.',
  Delete: '지우기',
  Keep: '남기기',
  Close: '닫기',
  'Deleted {count} file(s).': '파일 {count}개를 지웠습니다.',
  'No files were deleted.': '지운 파일이 없습니다.',
  'Choose folder': '폴더 고르기',
  Next: '다음',
  'Not chosen yet.': '아직 고르지 않았습니다.',
  '1/3 · Choose a work folder': '1/3 · 작업 폴더 고르기',
  'Choose one folder that contains your repos and doc folders. rauha scans it and tells them apart. File contents are read only as needed when a job is given.':
    '레포와 문서 폴더가 들어 있는 폴더 하나를 고르세요. rauha가 훑어서 서로 구분합니다. 파일 내용은 작업을 맡길 때 필요한 만큼만 읽습니다.',
  'Choose another folder': '다른 폴더 고르기',
  '2/3 · Allow work in this folder?': '2/3 · 이 폴더에서 일해도 될까요?',
  'Teammates can read and edit files inside. Risky actions (pushing to a protected branch, changing production infrastructure) ask for permission each time.':
    '팀원이 안의 파일을 읽고 고칠 수 있습니다. 위험한 동작(보호 브랜치에 push, 운영 인프라 변경)은 그때마다 허락을 묻습니다.',
  'No git repo found in this folder. Questions and docs still work, but code work needs a folder with repos. Choose another folder or continue as is.':
    '이 폴더에서 git 레포를 찾지 못했습니다. 질문과 문서 작업은 되지만 코드 작업에는 레포가 있는 폴더가 필요합니다. 다른 폴더를 고르거나 그대로 진행하세요.',
  'Follow folder rules (default)': '폴더 규칙에 따름 (기본)',
  'Get started': '시작하기',
  Back: '뒤로',
  '3/3 · Claude account to use': '3/3 · 쓸 Claude 계정',
  'Choose the account to use. If you are not logged in yet, use the button below to log in in your browser. Tokens are never read.':
    '쓸 계정을 고르세요. 아직 로그인하지 않았다면 아래 버튼으로 브라우저에서 로그인하세요. 토큰은 읽지 않습니다.',
};
