// 選択した GAS プロジェクトごとに `clasp -P .clasp-<name>.json <args...>` を実行する。
// 対象は環境変数 GAS_PROJECT（カンマ区切り）で絞る。未指定なら全プロジェクト。
//   例: GAS_PROJECT=cleanup node scripts/clasp-each.mjs push --force
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { projectClaspFile, selectProjects } from './gas-projects.mjs';

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('usage: node scripts/clasp-each.mjs <clasp command> [options...]');
  process.exit(2);
}

const projects = selectProjects(process.env.GAS_PROJECT);
const missing = projects.filter((p) => !existsSync(projectClaspFile(p.name)));
if (missing.length > 0) {
  console.error(
    `.clasp-<name>.json not found for: ${missing.map((p) => p.name).join(', ')}\n` +
      'README の「初回セットアップ」に従って作成するか、GAS_PROJECT で対象を絞ること。',
  );
  process.exit(1);
}

for (const { name } of projects) {
  console.log(`\n=== ${name}: clasp ${args.join(' ')}`);
  const result = spawnSync('clasp', ['-P', projectClaspFile(name), ...args], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
