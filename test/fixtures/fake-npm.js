// 가짜 npm: AI CLI 설치 시험용. node fake-npm.js install --prefix <폴더> ... <패키지>@latest
// 그 폴더에 패키지를 흉내 낸 폴더를 만들고, 실행 파일은 가짜 AI CLI(fake-ai-cli.js)로 이어 준다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args[0] !== 'install') process.exit(0); // node --test 가 그냥 실행할 때
const dir = args[args.indexOf('--prefix') + 1];
const spec = args.at(-1);
const pkg = spec.replace(/@latest$/, '');
const kind = { '@google/gemini-cli': 'gemini', '@anthropic-ai/claude-code': 'claude', '@openai/codex': 'codex' }[pkg];
await new Promise((r) => setTimeout(r, Number(process.env.FAKE_NPM_MS || 300)));
if (process.env.FAKE_NPM_FAIL) {
  console.error('npm error code ENOTFOUND\nnpm error network request to https://registry.npmjs.org failed');
  process.exit(1);
}
console.log(`added 3 packages in 1s (${pkg})`);
const root = path.join(dir, 'node_modules', ...pkg.split('/'));
fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
const fake = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-ai-cli.js')).href;
fs.writeFileSync(path.join(root, 'bin', 'run.js'), `process.argv.splice(2, 0, ${JSON.stringify(kind)});\nawait import(${JSON.stringify(fake)});\n`);
fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: pkg, version: '9.9.9', type: 'module', bin: { [kind]: 'bin/run.js' } }));
