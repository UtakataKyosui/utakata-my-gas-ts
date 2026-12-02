/**
 * GAS 公開エントリ。
 *
 * ここで export した名前だけが、ビルド時に dist/Code.js のトップレベル
 * `function <name>() {}` として生成され、トリガーやエディタから呼べるようになる。
 * 公開ハンドラを追加・削除したら scripts/gas-handlers.mjs の一覧も更新すること
 * （スモークテストとユニットテストが参照する）。
 */
export { autoLabelNewMail } from './features/autoLabel/index';
export { cleanupMail } from './features/cleanup/index';
export { insertRecurringEvents } from './features/recurringEvents/index';
export { removeTriggers, setupTriggers } from './triggers';
