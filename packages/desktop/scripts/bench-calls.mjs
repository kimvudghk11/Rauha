// session-bench 기록(calls.jsonl)을 역할별 표로: 첫 맥락(쓰기+읽기)·출력·턴·도구
// 쓰는 법: node packages/desktop/scripts/bench-calls.mjs <기록 폴더>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const lines = readFileSync(join(process.argv[2], 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
let total = { w: 0, r: 0, o: 0 };
const rows = [];
// 이어받은(resume) 호출의 modelUsage 는 그 세션의 누적이라, 같은 역할의 앞 호출 값을 빼서 이번 차례 몫만 센다
// ponytail: 같은 역할의 바로 앞 호출을 이어받는다고 본다(벤치는 차례마다 한 대화). 역할이 여러 세션을 오가면 세션 id 를 기록해 나눌 것
const last = new Map();
for (const c of lines) {
  if (c.turn !== undefined) {
    rows.push(`\n[${c.turn}]`);
    continue;
  }
  let w = 0, r = 0, o = 0, i = 0;
  for (const [model, u] of Object.entries(c.models ?? {})) {
    if (model.includes('haiku')) continue; // SDK 안쪽 보조 호출(제목 등)
    w += u.cacheWrite; r += u.cacheRead; o += u.out; i += u.in;
  }
  const prev = c.resumed ? last.get(c.role) : undefined;
  last.set(c.role, { w, r, o, i });
  if (prev !== undefined) { w -= prev.w; r -= prev.r; o -= prev.o; i -= prev.i; }
  total = { w: total.w + w + i, r: total.r + r, o: total.o + o };
  const tools = (c.tools ?? []).map((t) => `${t.name.replace('mcp__rauha__', 'r:')}×${t.count}`).join(' ');
  rows.push(`${c.role.padEnd(12)} ${c.model.replace('claude-', '').padEnd(10)} ${c.resumed ? 'resume' : 'new   '} turns=${String(c.turns).padStart(2)} write=${String(w + i).padStart(6)} read=${String(r).padStart(7)} out=${String(o).padStart(5)} ${tools}`);
}
console.log(rows.join('\n'));
console.log(`\nTOTAL write=${total.w} read=${total.r} out=${total.o}  (가중 ≈ write×1.25 + read×0.1 + out×5 = ${Math.round(total.w * 1.25 + total.r * 0.1 + total.o * 5)})`);
