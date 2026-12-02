/**
 * dist/Code.js にトップレベル関数として存在しなければならない公開ハンドラ名。
 * src/main.ts の export と一致させること（test/main.test.ts と scripts/smoke.mjs が検証する）。
 * @type {readonly string[]}
 */
export const GAS_HANDLERS = [
  'autoLabelNewMail',
  'insertRecurringEvents',
  'cleanupMail',
  'setupTriggers',
  'removeTriggers',
];
