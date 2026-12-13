import { relativeToRoot } from '../../shared/path-pattern.js';
import { GitPublishIntent } from './git-publish-intent.js';

export type ToolDecision = 'allow' | 'ask' | 'deny';

export interface ToolVerdict {
  readonly decision: ToolDecision;
  readonly reason: string | null;
  /** true면 사용자 규칙('묻지 않고 할 것')으로도 풀리지 않고 늘 묻는다(강제 push처럼 되돌리기 어려운 동작) */
  readonly firm?: true;
}

const WRITE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);

/** 커밋·push는 사용자가 시켰을 때만 한다(GitPublishIntent). 시키지 않았으면 허락 카드로 묻는다. */
const GIT_PUBLISH = new Set(['commit', 'push', 'send-pack', 'http-push']);
/** push와 같은 일을 하는 하위 명령 */
const GIT_PUSHES = new Set(['push', 'send-pack', 'http-push']);
/**
 * 시켰어도 늘 묻는 push: 강제(--force, -f(묶음 옵션 포함), --force-with-lease, --force-if-includes, +refspec)와
 * 원격을 지우거나 통째로 맞추는 것(--delete, -d, :ref, --mirror, --prune).
 */
const FORCE_PUSH = /^(--force(-with-lease|-if-includes)?(=.*)?|--delete|--mirror|--prune|-[a-zA-Z]*[fd][a-zA-Z]*|\+\S.*|:\S+)$/;
/** 값을 하나 받는 gh 전역 옵션 */
const GH_VALUE_OPTIONS = new Set(['-R', '--repo', '--hostname']);
/** 안에 다른 명령(git push 같은)을 품을 수 있는 git 하위 명령 */
const GIT_NESTING = new Set(['submodule', 'rebase', 'bisect', 'filter-branch']);
/** 만들어 두면 다음 git 실행 때 명령이 돌아가는 git 설정(별칭, ssh·pager·fsmonitor·hooks·자격 증명 도우미) */
const GIT_EXEC_CONFIG = /^(alias\.|core\.(sshcommand|fsmonitor|hookspath|pager|editor|askpass)|credential\.helper|gpg\.program)/i;
/** .git 안의 hooks·config를 만지는 셸 명령 */
const GIT_INTERNALS = /(^|[\s"'=<>/\\])\.git[/\\](hooks|config)\b/i;
const GIT_WRITES = new Set([
  'reset', 'checkout', 'restore', 'switch', 'clean', 'stash', 'rebase', 'merge', 'cherry-pick',
  'revert', 'tag', 'rm', 'am', 'apply', 'update-ref', 'filter-branch', 'gc', 'prune',
]);
const DELETE_COMMANDS = new Set(['rm', 'rmdir', 'del', 'erase', 'rd', 'unlink', 'shred', 'remove-item', 'ri']);
const PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);

const ALLOW: ToolVerdict = { decision: 'allow', reason: null };
const ask = (reason: string): ToolVerdict => ({ decision: 'ask', reason });
const deny = (reason: string): ToolVerdict => ({ decision: 'deny', reason });

/** 다른 명령을 인자로 받아 실행하는 프로그램. 뒤따르는 단어들을 하나의 명령으로 다시 검사한다. */
const WRAPPERS = new Set([
  'bash', 'sh', 'zsh', 'cmd', 'powershell', 'pwsh', 'env', 'xargs', 'nohup', 'time', 'npx', 'exec', 'eval',
  'timeout', 'command', 'builtin', 'nice', 'ionice', 'setsid', 'doas', 'stdbuf', 'watch', 'busybox', 'unbuffer',
  'iex', 'invoke-expression', 'invoke-command', 'icm', 'start-process', 'start', 'call', 'ssh',
]);

/** 이 조각의 따옴표 글·heredoc 본문이 명령으로 실행되는가: 감싸는 프로그램(bash -c, sudo, ssh …)이나 git(-c alias.x='!…') 뒤 */
function takesCode(segment: string): boolean {
  const words = segment.trim().split(/\s+/).filter((w) => w !== '' && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
  if (words.length === 0) return false;
  if (programName(words[0] as string) === 'git') return true;
  return words.some((w) => WRAPPERS.has(programName(w)) || programName(w) === 'sudo');
}

/**
 * 실행되지 않는 따옴표 글(grep "a|unlink", echo "…")과 heredoc 본문(cat > f <<EOF …)을 비운다: 그 안의 rm·sudo 를 명령으로 읽어
 * 허락 카드를 띄우지 않게. 감싸는 셸의 인자, 큰따옴표 안 $( )·백틱, 따옴표 없는 heredoc 의 $( ), 셸로 넘기는 heredoc 은 그대로 둔다.
 */
function dropData(command: string): string {
  let out = '';
  let segment = '';
  const pending: { readonly end: string; readonly code: boolean; readonly expands: boolean }[] = [];
  let i = 0;
  while (i < command.length) {
    const c = command[i] as string;
    if (c === '\\') {
      out += command.slice(i, i + 2);
      segment += command.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < command.length && command[j] !== c) j += c === '"' && command[j] === '\\' ? 2 : 1;
      const body = command.slice(i + 1, j);
      // 프로그램 자리("rm" -rf, r'm')의 따옴표는 셸이 풀어 실행하므로 그대로 둔다
      const before = segment.trim().split(/\s+/).filter((w) => w !== '' && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
      const program = before.length === 0 || (before.length === 1 && !/\s$/.test(segment));
      const code = program || takesCode(segment) || (c === '"' && /\$\(|`/.test(body));
      out += code ? command.slice(i, j + 1) : ' _ ';
      segment += code ? body.replace(/\s+/g, '') : ' _ ';
      i = j + 1;
      continue;
    }
    const doc = c === '<' && command[i + 1] === '<' && command[i + 2] !== '<' ? /^<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(command.slice(i)) : null;
    if (doc !== null) {
      pending.push({ end: doc[2] as string, code: takesCode(segment), expands: doc[1] === '' });
      out += ' ';
      i += doc[0].length;
      continue;
    }
    if (c === '\n' && pending.length > 0) {
      out += '\n';
      i += 1;
      for (const p of pending.splice(0)) {
        const lines: string[] = [];
        while (i < command.length) {
          const nl = command.indexOf('\n', i);
          const line = command.slice(i, nl < 0 ? command.length : nl);
          i = nl < 0 ? command.length : nl + 1;
          if (line.trim() === p.end) break;
          lines.push(line);
        }
        const body = lines.join('\n');
        if (p.code || (p.expands && /\$\(|`/.test(body))) out += `${body}\n`;
      }
      segment = '';
      continue;
    }
    if (/[;&|\n()`]/.test(c)) segment = '';
    else segment += c;
    out += c;
    i += 1;
  }
  return out;
}
/** 값을 하나 받는 git 전역 옵션. 하위 명령을 찾을 때 그 값까지 건너뛴다. */
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);

/**
 * `a && b; c | d & e` → 조각마다 단어 목록. 괄호·`$(…)`·백틱은 경계로, 따옴표는 공백으로 본다.
 * 따옴표 안의 명령(`bash -c "git commit"`)도 같은 규칙으로 검사하기 위해서다.
 */
function segments(command: string): string[][] {
  // 공백이 든 따옴표 경로의 git("C:\Program Files\Git\cmd\git.exe")는 공백을 붙여 한 단어로 읽는다(따옴표 글을 비우기 전에)
  const gitPaths = command.replace(/"([^"]*[\\/]git(?:\.exe)?)"/gi, (_, path: string) => path.replace(/\s+/g, ''));
  return dropData(gitPaths)
    .replace(/\$\(|[()`]/g, ' ; ')
    .replace(/["']/g, '')
    .split(/&&|\|\||;|\||&|\n/)
    .map((part) => part.trim().split(/\s+/).filter((word) => word !== ''))
    .map((words) => {
      let i = 0;
      while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i] as string)) i += 1;
      return words.slice(i);
    })
    .filter((words) => words.length > 0);
}

/** `git -c alias.p=push p origin` → 풀어 쓴 명령 [git, push, origin]. 별칭이 아니면 null. */
function aliasOf(args: readonly string[], sub: string): readonly string[] | null {
  const at = args.indexOf(sub);
  for (let i = 0; i + 1 < at; i += 1) {
    const m = args[i] === '-c' ? /^alias\.([^=]+)=(.*)$/i.exec(args[i + 1] as string) : null;
    if (m === null || m[1] !== sub) continue;
    const value = (m[2] as string).trim();
    // 따옴표가 공백으로 바뀐 뒤라 값이 여러 단어로 흩어져 있을 수 있다: 하위 명령 앞 단어들이 전부 별칭 값이다
    const words = value.startsWith('!') ? value.slice(1).split(/\s+/) : ['git', ...value.split(/\s+/)];
    return [...words.filter((w) => w !== ''), ...args.slice(at + 1)];
  }
  return null;
}

/** `/usr/bin/git.exe` → `git` */
function programName(word: string): string {
  return (word.split(/[\\/]/).pop() as string).toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
}

function gitSubcommand(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (GIT_VALUE_OPTIONS.has(arg)) {
      i += 1;
      continue;
    }
    if (!arg.startsWith('-')) return arg;
  }
  return undefined;
}

/** 값을 하나 받는 aws 전역 옵션. 서비스·명령을 찾을 때 그 값까지 건너뛴다. */
const AWS_VALUE_OPTIONS = new Set(['--profile', '--region', '--output', '--endpoint-url', '--query', '--cli-input-json', '--cli-input-yaml', '--color', '--ca-bundle', '--cli-read-timeout', '--cli-connect-timeout']);
/** 이 말로 시작하는 aws 명령은 읽기만 한다(describe-instances, list-buckets, get-caller-identity …). */
const AWS_READ_PREFIXES = ['describe-', 'list-', 'get-', 'head-', 'lookup-', 'batch-get-', 'search-'];
const AWS_READ_EXACT = new Set(['ls', 'scan', 'query', 'help', 'wait']);
const INFRA_WRITES: Readonly<Record<string, ReadonlySet<string>>> = {
  terraform: new Set(['apply', 'destroy', 'import', 'taint', 'untaint', 'refresh', 'state', 'force-unlock']),
  cdk: new Set(['deploy', 'destroy', 'bootstrap', 'import']),
};
const KUBECTL_READS = new Set(['get', 'describe', 'logs', 'top', 'explain', 'version', 'api-resources', 'api-versions', 'cluster-info', 'diff', 'events', 'config']);

const firstWord = (args: readonly string[]): string => args.find((a) => !a.startsWith('-')) ?? '';

/** 자격 증명 값이 든 설정 이름(`profile.dev.aws_secret_access_key`처럼 프로필이 앞에 붙기도 한다) */
const AWS_SECRET_KEYS = /(^|\.)(aws_access_key_id|aws_secret_access_key|aws_session_token)$/;
/** 설정을 읽기만 하는 aws configure 명령 */
const CONFIGURE_READS = new Set(['list', 'list-profiles', 'get']);

/**
 * aws configure: 설정된 프로필·리전은 읽어야 어느 계정으로 일할지 안다. 비밀 값은 읽지도 쓰지도 않고,
 * 키를 입력받는 대화형 설정(`aws configure`, `aws configure sso`)은 rauha에서 끝나지 않으니 사용자에게 맡긴다.
 */
function assessConfigure(operation: string | undefined, key: string | undefined): ToolVerdict {
  const yourself = 'aws configure: 키 입력은 rauha가 하지 않아요. 터미널에서 직접 설정해 주세요';
  if (operation === undefined || operation === 'sso') return deny(yourself);
  if (operation === 'export-credentials') return deny('aws configure export-credentials: 자격 증명 값은 rauha가 보지 않아요');
  if ((operation === 'get' || operation === 'set') && key !== undefined && AWS_SECRET_KEYS.test(key)) return deny('aws configure: 자격 증명 값은 rauha가 읽거나 쓰지 않아요');
  if (CONFIGURE_READS.has(operation)) return ALLOW;
  return ask(`AWS 설정 바꾸기 (aws configure ${operation})`);
}

/** aws <서비스> <명령>: 조회는 허용하고 변경은 묻는다. */
function assessAws(args: readonly string[]): ToolVerdict {
  const words: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (AWS_VALUE_OPTIONS.has(arg)) {
      i += 1;
      continue;
    }
    if (!arg.startsWith('-')) words.push(arg);
  }
  const [service, operation, key] = words;
  if (service === undefined) return ALLOW;
  if (service === 'configure') return assessConfigure(operation, key);
  if (service === 'sso' && operation === 'login') return ask('AWS SSO 로그인 (브라우저에서 승인이 필요해요)');
  if (operation === undefined) return ALLOW;
  if (AWS_READ_EXACT.has(operation) || AWS_READ_PREFIXES.some((p) => operation.startsWith(p))) return ALLOW;
  return ask(`AWS 변경 (aws ${service} ${operation})`);
}

/** 쓰기 명령 이름이지만 목록만 보는 꼴: `git stash list|show`, `git tag`(인자 없이)·`git tag -l|--list|-n|--contains|--sort…` */
function gitListsOnly(sub: string, after: readonly string[]): boolean {
  if (sub === 'stash') return after[0] === 'list' || after[0] === 'show';
  if (sub === 'tag') return after.every((a) => /^(-l|--list|-n\d*|--contains|--merged|--no-merged|--points-at|--sort=.*|--format=.*|--column|-i|--ignore-case)$/.test(a) || !a.startsWith('-')) && (after.length === 0 || after.some((a) => /^(-l|--list|-n\d*|--contains|--merged|--no-merged|--points-at)$/.test(a)));
  return false;
}

/** `git switch -c <이름> [시작점]`, `git checkout -b <이름> [시작점]`: 새 브랜치를 만들어 옮길 뿐 작업 트리의 변경을 버리지 않는다. */
function createsBranchOnly(sub: string, after: readonly string[]): boolean {
  const flags = sub === 'switch' ? ['-c', '--create'] : sub === 'checkout' ? ['-b'] : [];
  const [flag, name, start, ...rest] = after;
  return flag !== undefined && flags.includes(flag) && name !== undefined && !name.startsWith('-') && (start === undefined || !start.startsWith('-')) && rest.length === 0;
}

/** gh pr create / gh pr merge: 사용자가 시켰을 때만 한다. */
function assessGh(args: readonly string[], intent: GitPublishIntent): ToolVerdict {
  const words: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    if (GH_VALUE_OPTIONS.has(arg)) {
      i += 1;
      continue;
    }
    if (!arg.startsWith('-')) words.push(arg);
  }
  const [group, action] = words;
  if (group !== 'pr') return ALLOW;
  if (action === 'create') return intent.allowsPullRequest() ? ALLOW : ask('PR 만들기 (gh pr create): 시키지 않은 PR이에요');
  if (action === 'merge') return intent.allowsMerge() ? ALLOW : ask('PR 머지 (gh pr merge): 시키지 않은 머지예요');
  return ALLOW;
}

/** git commit·push 판정. 시킨 일이면 허용, 아니면 묻는다. 강제 push는 시켜도 늘 묻는다. */
function assessPublish(sub: string, args: readonly string[], intent: GitPublishIntent): ToolVerdict {
  if (!GIT_PUSHES.has(sub)) return intent.allowsCommit() ? ALLOW : ask('git commit: 시키지 않은 커밋이에요');
  if (args.slice(args.indexOf(sub) + 1).some((a) => FORCE_PUSH.test(a))) return { ...ask(`git ${sub}: 강제 push·원격 브랜치 지우기는 시킨 일이어도 확인해요`), firm: true };
  return intent.allowsPush() ? ALLOW : ask(`git ${sub}: 시키지 않은 push예요`);
}

function worst(verdicts: readonly ToolVerdict[]): ToolVerdict {
  // 같은 등급이면 firm 한 쪽을 남긴다(래퍼·sudo 안의 강제 push가 평범한 물음에 가려 규칙으로 풀리지 않게)
  return verdicts.reduce((acc, next) => (RANK[next.decision] > RANK[acc.decision] || (RANK[next.decision] === RANK[acc.decision] && next.firm === true && acc.firm !== true) ? next : acc), ALLOW);
}

/** Claude 로그인·API 토큰이 들 수 있는 환경변수 */
const SECRET_ENV = 'CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN';
const REVEAL_ENV = '환경변수 보기: Claude 로그인 토큰 같은 값이 대화에 나올 수 있어요';
/** 명령 글 전체에서 토큰 값을 펼치거나 환경 전체를 꺼내는 꼴(이름만 검색하는 grep·rg 는 해당하지 않는다) */
const RAW_REVEALS = [
  new RegExp(`\\$\\{?(${SECRET_ENV})\\b`),
  new RegExp(`\\$env:(${SECRET_ENV})\\b`, 'i'),
  new RegExp(`%(${SECRET_ENV})%`, 'i'),
  /\/proc\/[^\s/]+\/environ\b/,
  /\[(System\.)?Environment\]::GetEnvironmentVariables?\b/i,
];
/** node·bun·deno 로 코드를 돌릴 때만 보는 꼴: process.env 전체, 또는 토큰 변수 */
const RUNS_JS = /\b(node|bun|deno)\b[^|;&\n]*\s(-e|-p|--eval|--print|eval)\b/;
const JS_REVEALS = [/process\.env(?![\w.[])/, new RegExp(`process\\.env(\\.|\\[['"])(${SECRET_ENV})\\b`)];

function revealsSecretEnv(command: string): boolean {
  return RAW_REVEALS.some((r) => r.test(command)) || (RUNS_JS.test(command) && JS_REVEALS.some((r) => r.test(command)));
}

/** 환경 전체를 늘어놓는 명령(env·printenv·export -p·Get-ChildItem env: …)이거나 토큰 변수 하나를 꺼내는 printenv */
function dumpsEnvironment(program: string, args: readonly string[]): boolean {
  if (program === 'printenv') return args.filter((a) => !a.startsWith('-')).length === 0 || args.some((a) => new RegExp(`^(${SECRET_ENV})$`).test(a));
  if (program === 'env') return args.every((a) => a.startsWith('-') || /^[A-Za-z_]\w*=/.test(a));
  if (program === 'export' || program === 'declare' || program === 'typeset') return args.length === 0 || args.every((a) => /^-[a-zA-Z]*[px][a-zA-Z]*$/.test(a));
  if (program === 'set') return args.length === 0;
  if (['get-childitem', 'gci', 'dir', 'ls', 'get-item', 'gi'].includes(program)) return args.some((a) => /^env:/i.test(a));
  return false;
}

function assessSegment(words: readonly string[], intent: GitPublishIntent): ToolVerdict {
  const program = programName(words[0] as string);
  const args = words.slice(1);
  if (dumpsEnvironment(program, args)) return ask(REVEAL_ENV);

  // 감싸는 프로그램(bash -c, cmd /c, xargs …)은 옵션을 건너뛰고 나머지를 명령으로 다시 본다.
  // 옵션 값(timeout 30, nice -n 5)이 끼어 있어도 놓치지 않게 뒤쪽 어느 단어부터든 명령으로 읽어 본다.
  if (WRAPPERS.has(program) || program === 'sudo') {
    const rest = args.filter((a) => !/^[-/][A-Za-z]+$/.test(a));
    // 옵션을 뺀 목록만 보면 안쪽 명령의 옵션(git push -f 의 -f)까지 사라지므로, 원래 목록에서도 한 번씩 읽는다
    const gitInner = args.flatMap((w, i) => (programName(w) === 'git' ? [assessSegment(args.slice(i), intent)] : []));
    const inner = [...rest.map((_, i) => assessSegment(rest.slice(i), intent)), ...gitInner];
    return worst(program === 'sudo' ? [ask('sudo 실행'), ...inner] : inner);
  }
  if (DELETE_COMMANDS.has(program)) return ask(`파일 지우기 (${program})`);
  if (program === 'find') {
    if (args.includes('-delete')) return ask('파일 지우기 (find -delete)');
    const exec = args.findIndex((a) => a === '-exec' || a === '-execdir');
    if (exec >= 0 && args[exec + 1] !== undefined) return worst([assessSegment(args.slice(exec + 1), intent)]);
  }

  if (program === 'git') {
    // 셸 별칭(-c alias.x='!rm -rf y' x): 따옴표가 풀리면 값이 여러 단어로 흩어져 하위 명령을 잘못 찾으니, ! 뒤부터를 명령으로 본다
    const shellAlias = args.findIndex((a) => /^alias\.[^=]+=!/i.test(a));
    if (shellAlias >= 0) {
      const first = (args[shellAlias] as string).replace(/^alias\.[^=]+=!/i, '');
      const inner = [...(first === '' ? [] : [first]), ...args.slice(shellAlias + 1)];
      return inner.length === 0 ? ALLOW : assessSegment(inner, intent);
    }
    const sub = gitSubcommand(args);
    if (sub === undefined) return ALLOW;
    // 한 줄짜리 별칭(-c alias.p=push p, 또는 !명령)은 풀어서 다시 본다.
    const alias = aliasOf(args, sub);
    if (alias !== null) return assessSegment(alias, intent);
    if (GIT_PUBLISH.has(sub)) return assessPublish(sub, args, intent);
    if (sub === 'config' && args.some((a) => GIT_EXEC_CONFIG.test(a))) return ask('git 설정: 다음 git 실행 때 명령이 돌아갈 수 있는 값이에요');
    if (GIT_NESTING.has(sub)) {
      const after = args.slice(args.indexOf(sub) + 1);
      const nested = after.flatMap((w, i) => (programName(w) === 'git' ? [assessSegment(after.slice(i), intent)] : []));
      const own: ToolVerdict = GIT_WRITES.has(sub) ? ask(`git 쓰기 (git ${sub})`) : ALLOW;
      return worst([own, ...nested]);
    }
    if (createsBranchOnly(sub, args.slice(args.indexOf(sub) + 1))) return ALLOW;
    if (gitListsOnly(sub, args.slice(args.indexOf(sub) + 1))) return ALLOW;
    if (GIT_WRITES.has(sub)) return ask(`git 쓰기 (git ${sub})`);
    if (sub === 'branch' && args.some((a) => /^-(d|D|-delete)$/.test(a))) return ask('git 쓰기 (브랜치 삭제)');
    return ALLOW;
  }

  if (program === 'gh') return assessGh(args, intent);
  if (program === 'aws') return assessAws(args);
  if (program === 'terraform' || program === 'tofu') return INFRA_WRITES.terraform!.has(firstWord(args)) ? ask(`인프라 변경 (${program} ${firstWord(args)})`) : ALLOW;
  if (program === 'kubectl') return KUBECTL_READS.has(firstWord(args)) || firstWord(args) === '' ? ALLOW : ask(`쿠버네티스 변경 (kubectl ${firstWord(args)})`);
  if (program === 'cdk') return INFRA_WRITES.cdk!.has(firstWord(args)) ? ask(`인프라 변경 (cdk ${firstWord(args)})`) : ALLOW;

  if (PACKAGE_MANAGERS.has(program)) {
    if (args.includes('publish')) return ask(`배포 (${program} publish)`);
    if (args.includes('-g') || args.includes('--global') || args[0] === 'global') return ask(`전역 설치 (${program})`);
  }
  return ALLOW;
}

const RANK: Readonly<Record<ToolDecision, number>> = { allow: 0, ask: 1, deny: 2 };

/**
 * 팀원의 도구 호출 위험도. 기본은 허용하고, 정말 위험한 동작만 묻는다.
 * 역할별 쓰기 권한(WritePolicy)은 이것과 별개로 검사한다.
 * intent: 사용자가 이번 요청에서 커밋·push·PR을 시켰는지. 시켰으면 허용, 아니면 묻는다(강제 push는 늘 묻는다).
 */
export class ToolRisk {
  private constructor() {}

  static assess(tool: string, input: Record<string, unknown>, root: string, intent: GitPublishIntent = GitPublishIntent.none()): ToolVerdict {
    if (WRITE_TOOLS.has(tool)) {
      const path = input['file_path'] ?? input['notebook_path'];
      if (typeof path === 'string' && path.split(/[\\/]/).some((part) => part.toLowerCase() === '.git')) return deny('.git 안쪽(hooks·설정)은 팀원이 쓰지 않아요. 다음 git 실행 때 명령이 돌아갈 수 있어요');
      if (typeof path === 'string' && relativeToRoot(root, path) === null) {
        return ask(`작업 폴더 밖에 쓰기 (${path})`);
      }
      return ALLOW;
    }
    if (tool === 'Bash' || tool === 'PowerShell') {
      const command = input['command'];
      if (typeof command !== 'string') return ALLOW;
      return worst([GIT_INTERNALS.test(command) ? ask('.git 안쪽(hooks·설정)을 건드리는 명령') : ALLOW, revealsSecretEnv(command) ? ask(REVEAL_ENV) : ALLOW, ...segments(command).map((words) => assessSegment(words, intent))]);
    }
    return ALLOW;
  }
}
