import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin, type RolldownOptions } from 'rolldown';
import { GAS_PROJECTS, projectDist, projectEntry, projectManifest } from './scripts/gas-projects.mjs';

/** IIFE の戻り値（エントリの exports）を保持するグローバル変数名。 */
const GLOBAL_NAME = '_GAS';
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * GAS はトップレベルの `function name() {}` しかトリガー／エディタから呼べない。
 * IIFE 出力のエントリチャンクの export 名（RenderedChunk.exports）を読み取り、
 * `_GAS.<name>` へ委譲するトップレベル関数を末尾に生成する。
 */
function gasEntryFunctions(): Plugin {
  return {
    name: 'gas-entry-functions',
    renderChunk(code, chunk) {
      if (!chunk.isEntry) return null;
      if (chunk.exports.length === 0) {
        this.error('Entry chunk has no exports; nothing would be callable from GAS.');
      }
      const stubs = chunk.exports.map((name) => {
        if (name === 'default' || !IDENTIFIER.test(name)) {
          this.error(`Export "${name}" cannot be exposed as a GAS top-level function. Use a named export.`);
        }
        return `function ${name}() {\n  return ${GLOBAL_NAME}.${name}.apply(this, arguments);\n}`;
      });
      return { code: `${code}\n${stubs.join('\n')}\n`, map: null };
    },
  };
}

/** appsscript.json マニフェストを出力先に並べて出力する。 */
function gasManifest(path: string): Plugin {
  return {
    name: 'gas-manifest',
    buildStart() {
      this.addWatchFile(path);
    },
    generateBundle() {
      const source = readFileSync(path, 'utf8');
      JSON.parse(source); // 壊れた JSON を push しないよう検証
      this.emitFile({ type: 'asset', fileName: 'appsscript.json', source });
    },
  };
}

/** GAS プロジェクトごとに dist/<name>/Code.js と appsscript.json を出力する。 */
export default defineConfig(
  GAS_PROJECTS.map(
    (project): RolldownOptions => ({
      input: projectEntry(project.name),
      platform: 'neutral',
      plugins: [gasEntryFunctions(), gasManifest(projectManifest(project.name))],
      output: {
        dir: projectDist(project.name),
        entryFileNames: 'Code.js',
        cleanDir: true,
        format: 'iife',
        name: GLOBAL_NAME,
        exports: 'named',
        sourcemap: false,
        minify: false,
      },
    }),
  ),
);
