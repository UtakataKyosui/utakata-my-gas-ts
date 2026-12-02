// ビルド済みの dist/Code.js を node:vm 上で「GAS と同じくクラシックスクリプトとして」評価し、
// 公開ハンドラがトップレベル関数として定義されているかを検証する。
// 先に `pnpm build` を実行しておくこと。GAS サービス（GmailApp 等）は定義しない
// （トップレベルで呼んでいればここで ReferenceError になる）。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { GAS_HANDLERS } from './gas-handlers.mjs';

const root = new URL('..', import.meta.url);
const codePath = fileURLToPath(new URL('dist/Code.js', root));
const manifestPath = fileURLToPath(new URL('dist/appsscript.json', root));

assert.ok(existsSync(codePath), `${codePath} not found. Run \`pnpm build\` first.`);
assert.ok(existsSync(manifestPath), `${manifestPath} not found. Run \`pnpm build\` first.`);

const code = readFileSync(codePath, 'utf8');

// vm.Script はクラシックスクリプトとしてパースするため、import/export が残っていれば SyntaxError になる。
const script = new vm.Script(code, { filename: 'Code.js' });
const ctx = vm.createContext({});
script.runInContext(ctx);

for (const name of GAS_HANDLERS) {
  assert.equal(typeof ctx[name], 'function', `top-level function "${name}" is missing in dist/Code.js`);
  assert.match(code, new RegExp(`^function ${name}\\(`, 'm'), `"${name}" is not a top-level function declaration`);
}

const exported = Object.keys(ctx._GAS ?? {}).sort();
assert.deepEqual(
  exported,
  [...GAS_HANDLERS].sort(),
  'src/main.ts exports and scripts/gas-handlers.mjs are out of sync',
);

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
assert.equal(manifest.runtimeVersion, 'V8');

console.log(`smoke OK: ${GAS_HANDLERS.join(', ')}`);
