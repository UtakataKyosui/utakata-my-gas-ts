/**
 * 不要メールのゴミ箱移動プロジェクトのトリガー設定（純粋なデータ。ここで GAS サービスを呼ばないこと）。
 *
 * 変更したら `GAS_PROJECT=cleanup pnpm push` してから、GAS エディタで `setupTriggers` を再実行する。
 */
import type { TriggerSchedule } from '../../triggers.config';

/**
 * setupTriggers が削除・再作成の対象にするハンドラ名。
 * スケジュールから外したハンドラのトリガーも、ここに残しておけば setupTriggers で削除される。
 */
export const MANAGED_HANDLERS: readonly string[] = [
  'cleanupMail',
  // 3 機能を 1 プロジェクトにまとめていた頃のトリガー。setupTriggers の実行で削除される。
  'autoLabelNewMail',
  'insertRecurringEvents',
];

export const TRIGGER_SCHEDULES: readonly TriggerSchedule[] = [
  // 不要メールのゴミ箱移動: 毎日 3 時台
  { handler: 'cleanupMail', type: 'everyDays', days: 1, atHour: 3 },
];
