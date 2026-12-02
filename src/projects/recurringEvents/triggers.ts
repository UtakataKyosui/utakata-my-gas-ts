/**
 * 定期予定のカレンダー挿入プロジェクトのトリガー設定（純粋なデータ。ここで GAS サービスを呼ばないこと）。
 *
 * 変更したら `GAS_PROJECT=recurringEvents pnpm push` してから、GAS エディタで `setupTriggers` を再実行する。
 */
import type { TriggerSchedule } from '../../triggers.config';

/**
 * setupTriggers が削除・再作成の対象にするハンドラ名。
 * スケジュールから外したハンドラのトリガーも、ここに残しておけば setupTriggers で削除される。
 */
export const MANAGED_HANDLERS: readonly string[] = ['insertRecurringEvents'];

export const TRIGGER_SCHEDULES: readonly TriggerSchedule[] = [
  // 定期予定の挿入: 毎日 4 時台
  { handler: 'insertRecurringEvents', type: 'everyDays', days: 1, atHour: 4 },
];
