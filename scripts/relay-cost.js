// 중계(ai-relay) 폴더의 질문·답 파일로 AI 호출 수·토큰·비용을 어림한다.
//   node scripts/relay-cost.js <relay폴더> [...]
// 토큰은 글자 수로 어림: 한글 1자 ≈ 1 토큰, 그 밖(영문·코드·기호) 약 3.5자 ≈ 1 토큰 (Claude 토크나이저 대략값)
import fs from 'node:fs';
import path from 'node:path';

export const PRICES = { 'Opus 5.5': [4, 20], 'Sonnet 5.5': [2, 10] }; // $/MTok 입력·출력
export function estTokens(s) {
  const t = String(s || '');
  const ko = (t.match(/[ㄱ-ㆎ가-힣]/g) || []).length;
  return Math.round(ko + (t.length - ko) / 3.5);
}

export function relayCost(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^q-\d+\.md$/.test(f)).sort();
  let input = 0;
  let output = 0;
  for (const f of files) {
    input += estTokens(fs.readFileSync(path.join(dir, f), 'utf8'));
    const a = path.join(dir, f.replace(/^q-/, 'a-'));
    if (fs.existsSync(a)) output += estTokens(fs.readFileSync(a, 'utf8'));
  }
  const cost = Object.fromEntries(Object.entries(PRICES).map(([m, [i, o]]) => [m, Math.round((input * i + output * o) / 1e4) / 100]));
  return { calls: files.length, input, output, cost };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const d of process.argv.slice(2)) console.log(path.basename(d), JSON.stringify(relayCost(d)));
}
