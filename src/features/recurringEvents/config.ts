import type { RecurringEventsConfig } from './schedule';

/**
 * 定期予定の設定（ユーザーが編集する）。
 *
 * - 曜日は 0=日, 1=月, 2=火, 3=水, 4=木, 5=金, 6=土。
 * - 時刻は `HH:mm`（Asia/Tokyo の壁時計時刻）。終日は `{ allDay: true }`。
 * - `id` は挿入済み判定に使うので、運用開始後に変えると同じ予定が二重に作られる。
 * - ルールを削除・変更しても、作成済みの予定は変更・削除されない（手動で消す）。
 */
export const RECURRING_EVENTS_CONFIG: RecurringEventsConfig = {
  // calendarId: 'xxxxxxxx@group.calendar.google.com', // 省略時はデフォルトカレンダー
  daysAhead: 28,
  rules: [
    {
      id: 'weekly-meeting',
      title: '週次定例',
      recurrence: { type: 'weekly', weekdays: [1] },
      time: { start: '10:00', end: '10:30' },
      location: 'オンライン',
      enabled: false,
    },
    {
      id: 'invoice',
      title: '請求書処理',
      recurrence: { type: 'monthly', day: 1 },
      time: { allDay: true },
      color: 'RED',
      enabled: false,
    },
    {
      id: 'morning-review',
      title: '朝のタスク確認',
      recurrence: { type: 'weekdays' },
      time: { start: '09:00', end: '09:15' },
      enabled: false,
    },
    {
      id: 'month-end-closing',
      title: '月末締め',
      recurrence: { type: 'monthly', day: 'last' },
      time: { allDay: true },
      description: '経費精算・勤怠の締め',
      enabled: false,
    },
  ],
};
