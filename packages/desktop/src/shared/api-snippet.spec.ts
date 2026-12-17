import { describe, expect, it } from 'vitest';
import { ApiRequest } from './api-request.js';
import { SNIPPET_LANGS, toSnippet, type SnippetLang } from './api-snippet.js';

// 시험용 가짜 비밀은 조각을 이어 붙여 만든다
const FAKE = ['tok', 'en-abc', '123456'].join('');
const PASS = ['pw', '-hunter', '2'].join('');
const LANGS = SNIPPET_LANGS.map(([id]) => id);
const kv = (key: string, value: string, enabled = true) => ({ key, value, enabled });
const req = (p: Partial<Parameters<typeof ApiRequest.create>[0]> = {}): ApiRequest => ApiRequest.create({ id: 'r1', name: 'Create user', url: 'http://api.test/users', ...p });
const snip = (r: ApiRequest, lang: SnippetLang, hideSecrets?: boolean): string => toSnippet(r, lang, hideSecrets === undefined ? {} : { hideSecrets });

const full = req({
  method: 'POST',
  url: '{{base}}/users',
  query: [kv('page', '1')],
  headers: [kv('X-Trace', 'abc')],
  body: { kind: 'json', text: '{"name":"kim"}' },
  auth: { kind: 'bearer', token: '{{token}}' },
});

describe('요청 코드 스니펫: 형식별 전체 모양', () => {
  it('cURL 은 줄을 \\ 로 이어 한 명령으로 만든다', () => {
    expect(snip(full, 'curl')).toBe(
      ["curl -X POST '{{base}}/users?page=1' \\", "  -H 'X-Trace: abc' \\", "  -H 'Authorization: Bearer {{token}}' \\", "  -H 'Content-Type: application/json' \\", `  --data-raw '{"name":"kim"}'`].join('\n'),
    );
  });
  it('fetch 는 method·headers·body 를 옵션 객체에 담는다', () => {
    expect(snip(full, 'fetch')).toBe(
      [
        "const response = await fetch('{{base}}/users?page=1', {",
        "  method: 'POST',",
        '  headers: {',
        "    'X-Trace': 'abc',",
        "    'Authorization': 'Bearer {{token}}',",
        "    'Content-Type': 'application/json',",
        '  },',
        `  body: '{"name":"kim"}',`,
        '});',
        'console.log(await response.text());',
      ].join('\n'),
    );
  });
  it('axios 는 axios({ method, url, headers, data }) 로 만든다', () => {
    expect(snip(full, 'axios')).toBe(
      [
        "import axios from 'axios';",
        '',
        'const response = await axios({',
        "  method: 'POST',",
        "  url: '{{base}}/users?page=1',",
        '  headers: {',
        "    'X-Trace': 'abc',",
        "    'Authorization': 'Bearer {{token}}',",
        "    'Content-Type': 'application/json',",
        '  },',
        `  data: '{"name":"kim"}',`,
        '});',
        'console.log(response.data);',
      ].join('\n'),
    );
  });
  it('Python 은 requests.request(메서드, 주소, ...) 로 만든다', () => {
    expect(snip(full, 'python')).toBe(
      [
        'import requests',
        '',
        'response = requests.request(',
        "    'POST',",
        "    '{{base}}/users?page=1',",
        '    headers={',
        "        'X-Trace': 'abc',",
        "        'Authorization': 'Bearer {{token}}',",
        "        'Content-Type': 'application/json',",
        '    },',
        `    data='{"name":"kim"}',`,
        ')',
        'print(response.text)',
      ].join('\n'),
    );
  });
  it('형식 목록은 cURL·fetch·axios·Python 네 가지다', () => {
    expect(LANGS).toEqual(['curl', 'fetch', 'axios', 'python']);
  });
});

describe('요청 코드 스니펫: 메서드와 본문 있음·없음', () => {
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const) {
    it(`${method} 요청은 네 형식 모두에 그 메서드가 들어간다`, () => {
      const r = req({ method });
      expect(snip(r, 'fetch')).toContain(`method: '${method}'`);
      expect(snip(r, 'axios')).toContain(`method: '${method}'`);
      expect(snip(r, 'python')).toContain(`'${method}',`);
      const curl = snip(r, 'curl');
      if (method === 'GET') expect(curl).not.toContain('-X');
      else if (method === 'HEAD') expect(curl).toContain(' -I ');
      else expect(curl).toContain(`-X ${method}`);
    });
  }
  it('GET·HEAD 는 본문을 적어 둬도 코드에 싣지 않는다(앱도 보내지 않는다)', () => {
    for (const method of ['GET', 'HEAD'] as const) {
      const r = req({ method, body: { kind: 'json', text: '{"a":1}' } });
      for (const lang of LANGS) {
        expect(snip(r, lang)).not.toContain('{"a":1}');
        expect(snip(r, lang)).not.toContain('Content-Type');
      }
    }
  });
  it('본문이 없는 POST 는 body·data 줄이 없다', () => {
    const r = req({ method: 'POST' });
    expect(snip(r, 'curl')).toBe("curl -X POST 'http://api.test/users'");
    expect(snip(r, 'fetch')).not.toContain('body');
    expect(snip(r, 'axios')).not.toContain('data:');
    expect(snip(r, 'python')).not.toContain('data=');
  });
  it('JSON 본문에 Content-Type 헤더를 직접 적었으면(대소문자 무관) 또 붙이지 않는다', () => {
    const r = req({ method: 'POST', headers: [kv('content-type', 'application/vnd.api+json')], body: { kind: 'json', text: '{}' } });
    for (const lang of LANGS) {
      const out = snip(r, lang);
      expect(out.match(/content-type/gi)).toHaveLength(1);
      expect(out).toContain('application/vnd.api+json');
    }
  });
  it('raw 본문은 Content-Type 을 붙이지 않고 그대로 싣는다', () => {
    const r = req({ method: 'POST', body: { kind: 'raw', text: 'hello' } });
    expect(snip(r, 'curl')).toBe("curl -X POST 'http://api.test/users' \\\n  --data-raw 'hello'");
    expect(snip(r, 'fetch')).not.toContain('Content-Type');
    expect(snip(r, 'python')).toContain("data='hello'");
  });
  it('꺼 둔 줄과 이름이 빈 줄은 쿼리·헤더 어디에도 나오지 않는다', () => {
    const r = req({ query: [kv('a', '1'), kv('off', '2', false), kv('', 'x')], headers: [kv('X-On', 'y'), kv('X-Off', 'z', false), kv(' ', 'w')] });
    for (const lang of LANGS) {
      const out = snip(r, lang);
      expect(out).toContain('a=1');
      expect(out).toContain('X-On');
      expect(out).not.toContain('off');
      expect(out).not.toContain('X-Off');
      expect(out).not.toContain('=x');
    }
  });
});

describe('요청 코드 스니펫: 주소·쿼리', () => {
  it('쿼리는 인코딩하되 {{변수}} 는 그대로 둔다', () => {
    const r = req({ url: '{{base}}/search', query: [kv('q', 'a b&c'), kv('who', '{{user}}')] });
    for (const lang of LANGS) expect(snip(r, lang)).toContain('{{base}}/search?q=a%20b%26c&who={{user}}');
  });
  it('주소에 이미 ?가 있으면 & 로 잇고, #조각은 쿼리 뒤에 둔다', () => {
    const r = req({ url: 'http://api.test/x?z=1#top', query: [kv('a', '1')] });
    expect(snip(r, 'fetch')).toContain("fetch('http://api.test/x?z=1&a=1#top'");
  });
  it('경로 변수는 값으로 채우고 값 없는 것은 :이름 그대로 둔다', () => {
    const r = req({ url: 'http://api.test/users/:id/posts/:post', pathVars: [kv('id', '7')] });
    expect(snip(r, 'curl')).toContain("'http://api.test/users/7/posts/:post'");
  });
  it('한글 쿼리 값은 UTF-8 퍼센트 인코딩으로 쓴다', () => {
    const r = req({ query: [kv('name', '한글')] });
    for (const lang of LANGS) expect(snip(r, lang)).toContain('name=%ED%95%9C%EA%B8%80');
  });
});

describe('요청 코드 스니펫: 따옴표·줄바꿈·한글', () => {
  const tricky = "it's a \\ test\nline2\ttab";
  it('JS·Python 은 작은따옴표·역슬래시·줄바꿈·탭을 이스케이프한 한 줄 글자로 쓴다', () => {
    const r = req({ method: 'POST', headers: [kv('X-Note', "it's")], body: { kind: 'raw', text: tricky } });
    for (const lang of ['fetch', 'axios', 'python'] as const) {
      const out = snip(r, lang);
      expect(out).toContain("'X-Note': 'it\\'s'");
      expect(out).toContain("'it\\'s a \\\\ test\\nline2\\ttab'");
    }
  });
  it('cURL 은 작은따옴표를 닫고 다시 열어 쓰고 줄바꿈은 따옴표 안에 그대로 둔다', () => {
    const r = req({ method: 'POST', headers: [kv('X-Note', "it's")], body: { kind: 'raw', text: "a'b\nc" } });
    const out = snip(r, 'curl');
    expect(out).toContain("-H 'X-Note: it'\\''s'");
    expect(out).toContain("--data-raw 'a'\\''b\nc'");
  });
  it('한글 본문은 이스케이프 없이 그대로 두고, Python 은 UTF-8 로 인코딩해 보낸다', () => {
    const r = req({ method: 'POST', body: { kind: 'json', text: '{"name":"김철수"}' } });
    for (const lang of LANGS) expect(snip(r, lang)).toContain('김철수');
    expect(snip(r, 'python')).toContain(`data='{"name":"김철수"}'.encode('utf-8')`);
  });
  it('영문 본문의 Python 은 encode 를 붙이지 않는다', () => {
    expect(snip(req({ method: 'POST', body: { kind: 'raw', text: 'abc' } }), 'python')).not.toContain('encode');
  });
});

describe('요청 코드 스니펫: 폼·multipart', () => {
  const form = req({ method: 'POST', body: { kind: 'form', fields: [kv('a', '1 2'), kv('off', 'x', false), kv('b', '한')] } });
  it('form 은 형식마다 urlencoded 로 싣고 Content-Type 을 붙인다', () => {
    expect(snip(form, 'curl')).toContain("--data-urlencode 'a=1 2'");
    expect(snip(form, 'curl')).toContain("--data-urlencode 'b=한'");
    expect(snip(form, 'curl')).not.toContain('off');
    expect(snip(form, 'fetch')).toContain("body: new URLSearchParams([['a', '1 2'], ['b', '한']]),");
    expect(snip(form, 'axios')).toContain("data: new URLSearchParams([['a', '1 2'], ['b', '한']]),");
    expect(snip(form, 'python')).toContain("data=[('a', '1 2'), ('b', '한')],");
    for (const lang of LANGS) expect(snip(form, lang)).toContain('application/x-www-form-urlencoded');
  });
  const multi = req({
    method: 'POST',
    headers: [kv('Content-Type', 'multipart/form-data; boundary=x')],
    body: { kind: 'multipart', parts: [{ ...kv('title', 'hi'), file: false }, { ...kv('avatar', 'C:\\pics\\me.png'), file: true }] },
  });
  it('multipart 는 파일을 경로로 읽게 쓰고 직접 적은 multipart Content-Type 은 뗀다', () => {
    expect(snip(multi, 'curl')).toBe("curl -X POST 'http://api.test/users' \\\n  --form-string 'title=hi' \\\n  -F 'avatar=@C:\\pics\\me.png'");
    const fetchOut = snip(multi, 'fetch');
    expect(fetchOut).toContain("import { openAsBlob } from 'node:fs';");
    expect(fetchOut).toContain("form.append('title', 'hi');");
    expect(fetchOut).toContain("form.append('avatar', await openAsBlob('C:\\\\pics\\\\me.png'), 'me.png');");
    expect(fetchOut).toContain('body: form,');
    expect(snip(multi, 'axios')).toContain('data: form,');
    const py = snip(multi, 'python');
    expect(py).toContain("files=[('title', (None, 'hi')), ('avatar', ('me.png', open('C:\\\\pics\\\\me.png', 'rb')))],");
    for (const lang of LANGS) expect(snip(multi, lang)).not.toMatch(/content-type/i);
  });
});

describe('요청 코드 스니펫: 인증 값 가리기', () => {
  const bearer = req({ method: 'POST', auth: { kind: 'bearer', token: FAKE } });
  it('기본값은 가리기라서 Bearer 토큰이 <TOKEN> 으로 바뀐다', () => {
    for (const lang of LANGS) {
      const out = snip(bearer, lang);
      expect(out).not.toContain(FAKE);
      expect(out).toContain('Bearer <TOKEN>');
    }
  });
  it('가리기를 끄면 값이 그대로 나온다', () => {
    for (const lang of LANGS) expect(snip(bearer, lang, false)).toContain(`Bearer ${FAKE}`);
  });
  it('변수 {{token}} 은 가리지 않고 그대로 둔다', () => {
    const r = req({ auth: { kind: 'bearer', token: '{{token}}' } });
    for (const lang of LANGS) expect(snip(r, lang)).toContain('Bearer {{token}}');
  });
  it('Basic 은 사용자 이름은 두고 비밀번호만 <PASSWORD> 로 바꾼다', () => {
    const r = req({ auth: { kind: 'basic', username: 'kim', password: PASS } });
    expect(snip(r, 'curl')).toContain("-u 'kim:<PASSWORD>'");
    expect(snip(r, 'fetch')).toContain("'Authorization': 'Basic ' + btoa('kim:<PASSWORD>'),");
    expect(snip(r, 'axios')).toContain("auth: { username: 'kim', password: '<PASSWORD>' },");
    expect(snip(r, 'python')).toContain("auth=('kim', '<PASSWORD>'),");
    for (const lang of LANGS) {
      expect(snip(r, lang)).not.toContain(PASS);
      expect(snip(r, lang, false)).toContain(PASS);
    }
  });
  it('Basic 의 비밀번호가 {{변수}} 면 그대로 둔다', () => {
    const r = req({ auth: { kind: 'basic', username: 'kim', password: '{{pw}}' } });
    expect(snip(r, 'curl')).toContain("-u 'kim:{{pw}}'");
  });
  it('API 키는 헤더든 쿼리든 <API_KEY> 로 바뀐다', () => {
    const header = req({ auth: { kind: 'apikey', name: 'X-API-Key', value: FAKE, in: 'header' } });
    const query = req({ auth: { kind: 'apikey', name: 'api_key', value: FAKE, in: 'query' } });
    for (const lang of LANGS) {
      expect(snip(header, lang)).toContain('X-API-Key');
      expect(snip(header, lang)).toContain('<API_KEY>');
      expect(snip(header, lang)).not.toContain(FAKE);
      expect(snip(query, lang)).toContain('http://api.test/users?api_key=<API_KEY>');
      expect(snip(query, lang)).not.toContain(FAKE);
      expect(snip(query, lang, false)).toContain(`api_key=${FAKE}`);
    }
  });
  it('Authorization 헤더에 직접 적은 값은 방식(Bearer·Basic)을 남기고 비밀만 가린다', () => {
    const a = req({ headers: [kv('Authorization', `Bearer ${FAKE}`)] });
    const b = req({ headers: [kv('authorization', 'Basic dXNlcjpwYXNz')] });
    const c = req({ headers: [kv('Authorization', FAKE)] });
    for (const lang of LANGS) {
      expect(snip(a, lang)).toContain('Bearer <TOKEN>');
      expect(snip(b, lang)).toContain('Basic <CREDENTIALS>');
      expect(snip(c, lang)).toContain('<TOKEN>');
      for (const r of [a, b, c]) expect(snip(r, lang)).not.toMatch(/dXNlcjpwYXNz|token-abc/);
    }
  });
  it('Authorization 헤더가 Bearer {{token}} 이면 그대로 둔다', () => {
    const r = req({ headers: [kv('Authorization', 'Bearer {{token}}')] });
    expect(snip(r, 'fetch')).toContain("'Authorization': 'Bearer {{token}}'");
  });
  it('Cookie·X-Api-Key 같은 민감한 헤더는 이름에서 만든 자리표시자로 바꾼다', () => {
    const r = req({ headers: [kv('Cookie', `sid=${FAKE}`), kv('X-Api-Key', FAKE), kv('Accept', 'application/json')] });
    const out = snip(r, 'fetch');
    expect(out).toContain("'Cookie': '<COOKIE>'");
    expect(out).toContain("'X-Api-Key': '<X_API_KEY>'");
    expect(out).toContain("'Accept': 'application/json'");
    expect(out).not.toContain(FAKE);
  });
  it('쿼리 표나 주소에 값으로 적힌 token·password 같은 비밀도 가린다', () => {
    const r = req({ url: `http://api.test/x?access_token=${FAKE}&page=2`, query: [kv('password', PASS), kv('token', '{{t}}'), kv('q', 'ok')] });
    for (const lang of LANGS) {
      const out = snip(r, lang);
      expect(out).toContain('access_token=<ACCESS_TOKEN>&page=2&password=<PASSWORD>&token={{t}}&q=ok');
      expect(out).not.toContain(FAKE);
      expect(out).not.toContain(PASS);
    }
  });
  it('form 의 password 같은 칸 값도 가린다', () => {
    const r = req({ method: 'POST', body: { kind: 'form', fields: [kv('user', 'kim'), kv('password', PASS)] } });
    for (const lang of LANGS) {
      expect(snip(r, lang)).toContain('<PASSWORD>');
      expect(snip(r, lang)).not.toContain(PASS);
    }
  });
  it('비어 있는 Bearer 토큰은 헤더를 만들지 않는다', () => {
    const r = req({ auth: { kind: 'bearer', token: '  ' } });
    for (const lang of LANGS) expect(snip(r, lang)).not.toContain('Authorization');
  });
});
