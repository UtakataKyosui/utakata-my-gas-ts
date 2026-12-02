/**
 * 時間主導トリガーの（再）登録と削除。スケジュールは ./triggers.config.ts。
 *
 * setupTriggers は冪等: 管理対象ハンドラのトリガーを全て削除してから作り直すので、
 * 何度実行してもハンドラごとに 1 つのトリガーになる。
 */
import {
  MANAGED_HANDLERS,
  TRIGGER_SCHEDULES,
  type TriggerSchedule,
  VALID_HOUR_INTERVALS,
  VALID_MINUTE_INTERVALS,
} from './triggers.config';

/** スケジュール設定の検証。問題があればエラーメッセージの配列を返す（空なら OK）。 */
export function validateSchedules(schedules: readonly TriggerSchedule[], managed: readonly string[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const s of schedules) {
    const where = `schedule "${s.handler}"`;
    if (!managed.includes(s.handler)) {
      errors.push(`${where}: handler is not in MANAGED_HANDLERS`);
    }
    if (seen.has(s.handler)) {
      errors.push(`${where}: duplicated handler`);
    }
    seen.add(s.handler);
    switch (s.type) {
      case 'everyMinutes':
        if (!(VALID_MINUTE_INTERVALS as readonly number[]).includes(s.minutes)) {
          errors.push(`${where}: minutes must be one of ${VALID_MINUTE_INTERVALS.join(', ')} (got ${s.minutes})`);
        }
        break;
      case 'everyHours':
        if (!(VALID_HOUR_INTERVALS as readonly number[]).includes(s.hours)) {
          errors.push(`${where}: hours must be one of ${VALID_HOUR_INTERVALS.join(', ')} (got ${s.hours})`);
        }
        break;
      case 'everyDays':
        if (!Number.isInteger(s.days) || s.days < 1) {
          errors.push(`${where}: days must be a positive integer (got ${s.days})`);
        }
        if (!Number.isInteger(s.atHour) || s.atHour < 0 || s.atHour > 23) {
          errors.push(`${where}: atHour must be an integer 0-23 (got ${s.atHour})`);
        }
        break;
      default: {
        const unknown: { type?: unknown } = s;
        errors.push(`${where}: unknown type ${String(unknown.type)}`);
      }
    }
  }
  return errors;
}

/** ログ用の人間向け表記。 */
export function describeSchedule(s: TriggerSchedule): string {
  switch (s.type) {
    case 'everyMinutes':
      return `${s.handler}: every ${s.minutes} min`;
    case 'everyHours':
      return `${s.handler}: every ${s.hours} h`;
    case 'everyDays':
      return `${s.handler}: every ${s.days} day(s) at ${s.atHour}:00-${s.atHour}:59`;
  }
}

/** 既存トリガーのうち、管理対象ハンドラのもの（= setupTriggers で削除するもの）を選ぶ。 */
export function selectManagedTriggers<T extends { getHandlerFunction(): string }>(
  triggers: readonly T[],
  managed: readonly string[],
): T[] {
  return triggers.filter((t) => managed.includes(t.getHandlerFunction()));
}

function createTrigger(s: TriggerSchedule): void {
  const builder = ScriptApp.newTrigger(s.handler).timeBased();
  switch (s.type) {
    case 'everyMinutes':
      builder.everyMinutes(s.minutes).create();
      return;
    case 'everyHours':
      builder.everyHours(s.hours).create();
      return;
    case 'everyDays':
      builder.everyDays(s.days).atHour(s.atHour).create();
      return;
  }
}

/** 設定を差し替えて実行する（テスト用）。検証に失敗した場合は既存トリガーに触れずに例外を投げる。 */
export function setupTriggersWith(schedules: readonly TriggerSchedule[], managed: readonly string[]): void {
  const errors = validateSchedules(schedules, managed);
  if (errors.length > 0) {
    throw new Error(`setupTriggers: invalid schedule config:\n${errors.join('\n')}`);
  }
  const stale = selectManagedTriggers(ScriptApp.getProjectTriggers(), managed);
  for (const t of stale) ScriptApp.deleteTrigger(t);
  for (const s of schedules) createTrigger(s);
  Logger.log(
    `setupTriggers: deleted ${stale.length}, created ${schedules.length}\n${schedules.map(describeSchedule).join('\n')}`,
  );
}

/** 時間主導トリガーを（再）登録する。GAS エディタから 1 回実行する（初回は認可ダイアログが出る）。 */
export function setupTriggers(): void {
  setupTriggersWith(TRIGGER_SCHEDULES, MANAGED_HANDLERS);
}

/** このプロジェクトに実行ユーザーが登録したトリガーを全て削除する（自動処理の停止用）。 */
export function removeTriggers(): void {
  const triggers = ScriptApp.getProjectTriggers();
  for (const t of triggers) ScriptApp.deleteTrigger(t);
  Logger.log(`removeTriggers: deleted ${triggers.length} trigger(s)`);
}
