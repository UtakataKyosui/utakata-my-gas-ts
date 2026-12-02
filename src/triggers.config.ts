/**
 * 時間主導トリガーのスケジュールの型と、GAS が受け付ける間隔。
 * 各プロジェクトのスケジュールは src/projects/<name>/triggers.ts に書く。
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
