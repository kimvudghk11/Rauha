import { isSensitiveHeaderName, isSensitiveQueryName, isVariableRef, variablesIn, type ApiMethod, type ApiRequest } from './api-request.js';

/** "요청 코드 복사"에서 고르는 형식 */
export const SNIPPET_LANGS = [
  ['curl', 'cURL'],
  ['fetch', 'JavaScript (fetch)'],
  ['axios', 'JavaScript (axios)'],
  ['python', 'Python (requests)'],
] as const;
export type SnippetLang = (typeof SNIPPET_LANGS)[number][0];

export interface SnippetOptions {
  /** 인증 값(토큰·비밀번호·API 키·Authorization 등)을 `<TOKEN>` 같은 자리표시자로 바꾼다. 기본 true */
  readonly hideSecrets?: boolean;
}

type Pair = readonly [string, string];
type Part = { readonly name: string; readonly value: string } | { readonly name: string; readonly file: string };
type Body = { readonly kind: 'none' } | { readonly kind: 'text'; readonly text: string } | { readonly kind: 'form'; readonly fields: readonly Pair[] } | { readonly kind: 'multipart'; readonly parts: readonly Part[] };

/** 네 형식이 같이 쓰는, 보낼 모양으로 풀어 낸 요청 */
interface Model {
  readonly method: ApiMethod;
  readonly url: string;
  readonly headers: readonly Pair[];
  readonly basic: { readonly user: string; readonly pass: string } | null;
  readonly body: Body;
}

/** 쿼리 이름에서 자리표시자를 만든다: api_key → <API_KEY> */
const placeholder = (name: string): string => `<${name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'SECRET'}>`;
const isLiteral = (value: string): boolean => value.trim() !== '' && variablesIn(value).length === 0;
/** 퍼센트 인코딩하되 {{변수}} 의 겹 중괄호는 그대로 둔다 */
const enc = (s: string): string => encodeURIComponent(s).replace(/%7B%7B/gi, '{{').replace(/%7D%7D/gi, '}}');

/** 헤더 값의 비밀 부분만 자리표시자로(Bearer·Basic 은 방식을 남긴다). 변수·빈 값은 그대로 */
function hideHeader(name: string, value: string): string {
  if (!isSensitiveHeaderName(name) || isVariableRef(value)) return value;
  const scheme = /^(Bearer|Basic)\s+(.+)$/i.exec(value.trim());
  if (scheme !== null) {
    const secret = (scheme[2] as string).trim();
    return isVariableRef(secret) ? value : `${scheme[1]} ${/^basic$/i.test(scheme[1] as string) ? '<CREDENTIALS>' : '<TOKEN>'}`;
  }
  return /^(proxy-)?authorization$/i.test(name.trim()) ? '<TOKEN>' : placeholder(name);
}

const hasHeader = (headers: readonly Pair[], name: string): boolean => headers.some(([k]) => k.toLowerCase() === name);

function buildModel(request: ApiRequest, hide: boolean): Model {
  const p = request.props;
  const secretValue = (name: string, value: string): string => (hide && isSensitiveQueryName(name) && isLiteral(value) ? placeholder(name) : value);

  // 주소: 경로 변수를 채우고, 주소에 값으로 적힌 비밀 쿼리를 가린 뒤 켜진 쿼리를 #조각 앞에 붙인다
  let url = request.urlWithPathVars();
  if (hide) url = url.replace(/([?&])([^=&#]+)=([^&#]*)/g, (m: string, sep: string, key: string, value: string) => (isSensitiveQueryName(decodeURIComponent(key)) && isLiteral(value) ? `${sep}${key}=${placeholder(key)}` : m));
  const queryParts = p.query.filter((q) => q.enabled && q.key !== '').map((q) => {
    const shown = secretValue(q.key, q.value);
    return `${enc(q.key)}=${shown === q.value ? enc(q.value) : shown}`;
  });

  const headers: [string, string][] = p.headers.filter((h) => h.enabled && h.key.trim() !== '').map((h) => [h.key.trim(), hide ? hideHeader(h.key, h.value) : h.value]);
  let basic: Model['basic'] = null;
  const a = p.auth;
  if (a.kind === 'bearer') {
    if (a.token.trim() !== '') headers.push(['Authorization', `Bearer ${hide && !isVariableRef(a.token) ? '<TOKEN>' : a.token.trim()}`]);
  } else if (a.kind === 'basic') {
    basic = { user: a.username, pass: hide && !isVariableRef(a.password) ? '<PASSWORD>' : a.password };
  } else if (a.kind === 'apikey' && a.name.trim() !== '') {
    const value = hide && !isVariableRef(a.value) ? '<API_KEY>' : a.value;
    if (a.in === 'header') headers.push([a.name.trim(), value]);
    else queryParts.push(`${enc(a.name)}=${value === a.value ? enc(value) : value}`);
  }

  if (queryParts.length > 0) {
    const at = url.indexOf('#');
    const base = at === -1 ? url : url.slice(0, at);
    const frag = at === -1 ? '' : url.slice(at);
    url = `${base}${base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?'}${queryParts.join('&')}${frag}`;
  }

  // GET·HEAD 는 본문을 싣지 않는다(앱의 보내기와 같다)
  let body: Body = { kind: 'none' };
  const b = p.body;
  if (p.method !== 'GET' && p.method !== 'HEAD') {
    if ((b.kind === 'json' || b.kind === 'raw') && b.text !== '') {
      body = { kind: 'text', text: b.text };
      if (b.kind === 'json' && !hasHeader(headers, 'content-type')) headers.push(['Content-Type', 'application/json']);
    } else if (b.kind === 'form') {
      const fields = b.fields.filter((f) => f.enabled && f.key !== '').map((f): Pair => [f.key, secretValue(f.key, f.value)]);
      if (fields.length > 0) {
        body = { kind: 'form', fields };
        if (!hasHeader(headers, 'content-type')) headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
      }
    } else if (b.kind === 'multipart') {
      const parts = b.parts.filter((f) => f.enabled && f.key !== '' && (!f.file || f.value.trim() !== '')).map((f): Part => (f.file ? { name: f.key, file: f.value.trim() } : { name: f.key, value: secretValue(f.key, f.value) }));
      if (parts.length > 0) {
        body = { kind: 'multipart', parts };
        // 경계(boundary)는 각 도구가 만든다: 직접 적은 multipart Content-Type 은 뗀다
        for (let i = headers.length - 1; i >= 0; i--) if ((headers[i] as Pair)[0].toLowerCase() === 'content-type' && /multipart\//i.test((headers[i] as Pair)[1])) headers.splice(i, 1);
      }
    }
  }
  return { method: p.method, url, headers, basic, body };
}

/** JS·Python 공통 작은따옴표 글자 */
const lit = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}'`;
const shq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
const fileName = (path: string): string => path.split(/[\\/]/).pop() || path;
const files = (m: Model): string[] => (m.body.kind === 'multipart' ? m.body.parts.flatMap((x) => ('file' in x ? [x.file] : [])) : []);

function curlCode(m: Model): string {
  const first = ['curl', ...(m.method === 'HEAD' ? ['-I'] : m.method !== 'GET' ? [`-X ${m.method}`] : []), shq(m.url)].join(' ');
  const parts: string[] = [first];
  for (const [k, v] of m.headers) parts.push(`-H ${shq(`${k}: ${v}`)}`);
  if (m.basic !== null) parts.push(`-u ${shq(`${m.basic.user}:${m.basic.pass}`)}`);
  const b = m.body;
  if (b.kind === 'text') parts.push(`--data-raw ${shq(b.text)}`);
  else if (b.kind === 'form') for (const [k, v] of b.fields) parts.push(`--data-urlencode ${shq(`${k}=${v}`)}`);
  else if (b.kind === 'multipart') for (const x of b.parts) parts.push('file' in x ? `-F ${shq(`${x.name}=@${x.file}`)}` : `--form-string ${shq(`${x.name}=${x.value}`)}`);
  return parts.join(' \\\n  ');
}

/** fetch·axios 가 같이 쓰는 앞부분(import·FormData)과 본문 값 */
function jsPrelude(m: Model, imports: readonly string[]): { readonly head: string[]; readonly data: string | null } {
  const head = [...imports, ...(files(m).length > 0 ? ["import { openAsBlob } from 'node:fs';"] : [])];
  if (head.length > 0) head.push('');
  const b = m.body;
  if (b.kind === 'text') return { head, data: lit(b.text) };
  if (b.kind === 'form') return { head, data: `new URLSearchParams([${b.fields.map(([k, v]) => `[${lit(k)}, ${lit(v)}]`).join(', ')}])` };
  if (b.kind === 'multipart') {
    head.push('const form = new FormData();');
    for (const x of b.parts) head.push('file' in x ? `form.append(${lit(x.name)}, await openAsBlob(${lit(x.file)}), ${lit(fileName(x.file))});` : `form.append(${lit(x.name)}, ${lit(x.value)});`);
    head.push('');
    return { head, data: 'form' };
  }
  return { head, data: null };
}

function fetchCode(m: Model): string {
  const { head, data } = jsPrelude(m, []);
  const headers = m.headers.map(([k, v]): string => `${lit(k)}: ${lit(v)}`);
  if (m.basic !== null) headers.push(`'Authorization': 'Basic ' + btoa(${lit(`${m.basic.user}:${m.basic.pass}`)})`);
  const opts = [`  method: ${lit(m.method)},`];
  if (headers.length > 0) opts.push('  headers: {', ...headers.map((h) => `    ${h},`), '  },');
  if (data !== null) opts.push(`  body: ${data},`);
  return [...head, `const response = await fetch(${lit(m.url)}, {`, ...opts, '});', 'console.log(await response.text());'].join('\n');
}

function axiosCode(m: Model): string {
  const { head, data } = jsPrelude(m, ["import axios from 'axios';"]);
  const opts = [`  method: ${lit(m.method)},`, `  url: ${lit(m.url)},`];
  if (m.headers.length > 0) opts.push('  headers: {', ...m.headers.map(([k, v]) => `    ${lit(k)}: ${lit(v)},`), '  },');
  if (m.basic !== null) opts.push(`  auth: { username: ${lit(m.basic.user)}, password: ${lit(m.basic.pass)} },`);
  if (data !== null) opts.push(`  data: ${data},`);
  return [...head, 'const response = await axios({', ...opts, '});', 'console.log(response.data);'].join('\n');
}

function pythonCode(m: Model): string {
  const opts = [`    ${lit(m.method)},`, `    ${lit(m.url)},`];
  if (m.headers.length > 0) opts.push('    headers={', ...m.headers.map(([k, v]) => `        ${lit(k)}: ${lit(v)},`), '    },');
  if (m.basic !== null) opts.push(`    auth=(${lit(m.basic.user)}, ${lit(m.basic.pass)}),`);
  const b = m.body;
  // requests 는 글자 본문을 Latin-1 로 보내서 한글이 있으면 UTF-8 로 직접 바꿔 준다
  // eslint-disable-next-line no-control-regex
  if (b.kind === 'text') opts.push(`    data=${lit(b.text)}${/[^\u0000-\u007f]/.test(b.text) ? ".encode('utf-8')" : ''},`);
  else if (b.kind === 'form') opts.push(`    data=[${b.fields.map(([k, v]) => `(${lit(k)}, ${lit(v)})`).join(', ')}],`);
  else if (b.kind === 'multipart') opts.push(`    files=[${b.parts.map((x) => ('file' in x ? `(${lit(x.name)}, (${lit(fileName(x.file))}, open(${lit(x.file)}, 'rb')))` : `(${lit(x.name)}, (None, ${lit(x.value)}))`)).join(', ')}],`);
  return ['import requests', '', 'response = requests.request(', ...opts, ')', 'print(response.text)'].join('\n');
}

/**
 * 요청을 cURL·fetch·axios·Python(requests) 코드 글로 만든다. 켜진 줄만 싣고 {{변수}} 는 그대로 둔다.
 * hideSecrets(기본 true)면 인증 값을 `<TOKEN>` 같은 자리표시자로 바꿔 클립보드·화면에 비밀이 남지 않게 한다.
 * 본문 안(JSON·raw)의 비밀은 가리지 않는다.
 */
export function toSnippet(request: ApiRequest, lang: SnippetLang, options: SnippetOptions = {}): string {
  const m = buildModel(request, options.hideSecrets ?? true);
  switch (lang) {
    case 'curl':
      return curlCode(m);
    case 'fetch':
      return fetchCode(m);
    case 'axios':
      return axiosCode(m);
    case 'python':
      return pythonCode(m);
  }
}
