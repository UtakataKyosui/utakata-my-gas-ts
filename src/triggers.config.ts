/**
 * 時間主導トリガーのスケジュール（純粋なデータ。ここで GAS サービスを呼ばないこと）。
 *
 * 変更したら `pnpm push` してから GAS エディタで `setupTriggers` を再実行する。
 * GAS には「メール受信時」トリガーが無いため、メール系はポーリング（定期実行）で処理する。
 */

/** ClockTriggerBuilder.everyMinutes が受け付ける値（これ以外は実行時エラー）。 */
export const VALID_MINUTE_INTERVALS = [1, 5, 10, 15, 30] as const;
/** ClockTriggerBuilder.everyHours が受け付ける値。 */
export const VALID_HOUR_INTERVALS = [1, 2, 4, 6, 8, 12] as const;

export type MinuteInterval = (typeof VALID_MINUTE_INTERVALS)[number];
export type HourInterval = (typeof VALID_HOUR_INTERVALS)[number];

export type TriggerSchedule =
  /** n 分ごと（everyMinutes(n)）。 */
  | { readonly handler: string; readonly type: 'everyMinutes'; readonly minutes: MinuteInterval }
  /** n 時間ごと（everyHours(n)）。 */
  | { readonly handler: string; readonly type: 'everyHours'; readonly hours: HourInterval }
  /**
   * n 日ごと、atHour 時台（everyDays(n).atHour(h)）。
   * 実行時刻は h:00〜h:59 のどこか（GAS の仕様）で、タイムゾーンは appsscript.json の timeZone。
   */
  | { readonly handler: string; readonly type: 'everyDays'; readonly days: number; readonly atHour: number };

/**
 * このスクリプトが管理するハンドラ名。setupTriggers はこれらのトリガーを全て削除してから
 * TRIGGER_SCHEDULES に従って作り直す（スケジュールから外したハンドラのトリガーも消える）。
 * 公開ハンドラ（src/main.ts）を定期実行したい場合はここにも追加する。
 */
export const MANAGED_HANDLERS: readonly string[] = ['autoLabelNewMail', 'insertRecurringEvents', 'cleanupMail'];

export const TRIGGER_SCHEDULES: readonly TriggerSchedule[] = [
  // 新着メールへのラベル付与: 10 分ごとにポーリング
  { handler: 'autoLabelNewMail', type: 'everyMinutes', minutes: 10 },
  // 定期予定の挿入: 毎日 4 時台
  { handler: 'insertRecurringEvents', type: 'everyDays', days: 1, atHour: 4 },
  // 不要メールのゴミ箱移動: 毎日 3 時台
  { handler: 'cleanupMail', type: 'everyDays', days: 1, atHour: 3 },
];
