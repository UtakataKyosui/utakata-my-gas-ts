/**
 * GAS プロジェクト「recurringEvents」（定期予定のカレンダー挿入）のエントリ。
 *
 * ここで export した名前だけが dist/recurringEvents/Code.js のトップレベル `function <name>() {}` になり、
 * トリガーやエディタから呼べる。公開ハンドラを変えたら scripts/gas-projects.mjs も更新すること。
 */
import { removeAllTriggers, setupTriggersWith } from '../../triggers';
import { MANAGED_HANDLERS, TRIGGER_SCHEDULES } from './triggers';

export { insertRecurringEvents } from '../../features/recurringEvents/index';

/** 時間主導トリガーを（再）登録する。GAS エディタから 1 回実行する（初回は認可ダイアログが出る）。 */
export function setupTriggers(): void {
  setupTriggersWith(TRIGGER_SCHEDULES, MANAGED_HANDLERS);
}

/** このプロジェクトのトリガーを全て削除する（自動処理の停止用）。 */
export function removeTriggers(): void {
  removeAllTriggers();
}
