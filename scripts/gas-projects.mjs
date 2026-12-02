/**
 * GAS プロジェクトの一覧。1 エントリが 1 つの Apps Script プロジェクト（scriptId）に対応する。
 *
 * - entry: ビルドのエントリ。ここで export した名前だけが dist/<name>/Code.js のトップレベル関数になる。
 * - handlers: entry の export と一致させること（test/projects.test.ts と scripts/smoke.mjs が検証する）。
 * - マニフェストは src/projects/<name>/appsscript.json、clasp 設定はリポジトリ直下の .clasp-<name>.json（git 管理外）。
 *   clasp 3 は rootDir がプロジェクトファイルのあるディレクトリの外を指すことを拒否するため、直下に置く。
 *
 * @typedef {{ readonly name: string; readonly handlers: readonly string[] }} GasProject
 * @type {readonly GasProject[]}
 */
export const GAS_PROJECTS = [
  { name: 'autoLabel', handlers: ['autoLabelNewMail', 'setupTriggers', 'removeTriggers'] },
  { name: 'recurringEvents', handlers: ['insertRecurringEvents', 'setupTriggers', 'removeTriggers'] },
  { name: 'cleanup', handlers: ['cleanupMail', 'setupTriggers', 'removeTriggers'] },
];

/** @param {string} name */
export const projectDir = (name) => `src/projects/${name}`;
/** @param {string} name */
export const projectEntry = (name) => `${projectDir(name)}/main.ts`;
/** @param {string} name */
export const projectManifest = (name) => `${projectDir(name)}/appsscript.json`;
/** @param {string} name */
export const projectDist = (name) => `dist/${name}`;
/** @param {string} name */
export const projectClaspFile = (name) => `.clasp-${name}.json`;

/**
 * 環境変数 GAS_PROJECT（カンマ区切り）で対象プロジェクトを絞る。未指定なら全プロジェクト。
 * @param {string | undefined} selector
 * @returns {readonly GasProject[]}
 */
export function selectProjects(selector) {
  if (selector === undefined || selector.trim() === '') return GAS_PROJECTS;
  const names = selector.split(',').map((s) => s.trim());
  const unknown = names.filter((n) => !GAS_PROJECTS.some((p) => p.name === n));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown GAS_PROJECT: ${unknown.join(', ')} (known: ${GAS_PROJECTS.map((p) => p.name).join(', ')})`,
    );
  }
  return GAS_PROJECTS.filter((p) => names.includes(p.name));
}
