// ビルド済みの dist/<name>/Code.js を node:vm 上で「GAS と同じくクラシックスクリプトとして」評価し、
// 各プロジェクトの公開ハンドラがトップレベル関数として定義されているかを検証する。
// 先に `pnpm build` を実行しておくこと。GAS サービス（GmailApp 等）は定義しない
// （トップレベルで呼んでいればここで ReferenceError になる）。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { GAS_PROJECTS, projectDist } from './gas-projects.mjs';

const root = new URL('..', import.meta.url);

for (const { name, handlers } of GAS_PROJECTS) {
  const codePath = fileURLToPath(new URL(`${projectDist(name)}/Code.js`, root));
  const manifestPath = fileURLToPath(new URL(`${projectDist(name)}/appsscript.json`, root));
  assert.ok(existsSync(codePath), `${codePath} not found. Run \`pnpm build\` first.`);
  assert.ok(existsSync(manifestPath), `${manifestPath} not found. Run \`pnpm build\` first.`);

  const code = readFileSync(codePath, 'utf8');

  // vm.Script はクラシックスクリプトとしてパースするため、import/export が残っていれば SyntaxError になる。
  const script = new vm.Script(code, { filename: `${name}/Code.js` });
  const ctx = vm.createContext({});
  script.runInContext(ctx);

  for (const handler of handlers) {
    assert.equal(typeof ctx[handler], 'function', `[${name}] top-level function "${handler}" is missing`);
    assert.match(
      code,
      new RegExp(`^function ${handler}\\(`, 'm'),
      `[${name}] "${handler}" is not a top-level function`,
    );
  }

  assert.deepEqual(
    Object.keys(ctx._GAS ?? {}).sort(),
    [...handlers].sort(),
    `[${name}] entry exports and scripts/gas-projects.mjs are out of sync`,
  );

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.runtimeVersion, 'V8', `[${name}] runtimeVersion must be V8`);

  console.log(`smoke OK [${name}]: ${handlers.join(', ')}`);
}
