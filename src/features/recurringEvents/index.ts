/**
 * 定期予定のカレンダー自動挿入（日次の時間主導トリガーから呼ばれる）。
 *
 * ルール（config.ts）を今日から daysAhead 日分の個別イベントに展開し、未作成のものだけを作成する。
 * 作成したイベントには `setTag(TAG_KEY, '<ruleId>@<YYYY-MM-DD>')` を付け、
 * 次回以降は同じ期間の既存イベントの getTag で照合してスキップする（冪等）。
 * 日付計算は純粋関数（schedule.ts / localDate.ts）で行い、ここは CalendarApp との薄い橋渡しだけを持つ。
 */
import { RECURRING_EVENTS_CONFIG } from './config';
import { localDateOf, toDate } from './localDate';
import {
  expandOccurrences,
  type Occurrence,
  planInsertions,
  type RecurringEventsConfig,
  TAG_KEY,
  windowFrom,
} from './schedule';

export interface InsertResult {
  readonly planned: number;
  readonly skipped: number;
  readonly created: number;
  readonly failed: number;
}

function openCalendar(calendarId: string | undefined): GoogleAppsScript.Calendar.Calendar {
  if (!calendarId) return CalendarApp.getDefaultCalendar();
  // 見つからない／権限がない場合、実行時は null が返る（d.ts 上は non-null）
  const calendar: GoogleAppsScript.Calendar.Calendar | null = CalendarApp.getCalendarById(calendarId);
  if (!calendar) throw new Error(`insertRecurringEvents: calendar not found: ${calendarId}`);
  return calendar;
}

function createEvent(calendar: GoogleAppsScript.Calendar.Calendar, o: Occurrence): void {
  const options: { description?: string; location?: string } = {};
  if (o.description !== undefined) options.description = o.description;
  if (o.location !== undefined) options.location = o.location;

  const event = o.timing.allDay
    ? calendar.createAllDayEvent(o.title, toDate(o.date), options)
    : calendar.createEvent(
        o.title,
        toDate(o.timing.start, o.timing.start),
        toDate(o.timing.end, o.timing.end),
        options,
      );
  event.setTag(TAG_KEY, o.key);
  if (o.color !== undefined) event.setColor(CalendarApp.EventColor[o.color]);
}

/**
 * 設定と現在時刻を受け取って挿入を実行する（テスト用に公開）。
 * 「今日」は now のローカル成分（GAS ではスクリプトの TZ = Asia/Tokyo）で決める。
 */
export function runRecurringEvents(config: RecurringEventsConfig, now: Date): InsertResult {
  const window = windowFrom(localDateOf(now), config.daysAhead);
  // 設定の検証もここで行われ、不正なら何も作らずに例外になる
  const occurrences = expandOccurrences(config, window);
  if (occurrences.length === 0) return { planned: 0, skipped: 0, created: 0, failed: 0 };

  const calendar = openCalendar(config.calendarId);
  // 展開と同じ期間で既存イベントを取得する（期間外のタグは照合不要）
  const existingKeys: string[] = [];
  for (const event of calendar.getEvents(toDate(window.start), toDate(window.endExclusive))) {
    // タグ未設定のとき実行時は null が返る
    const tag: string | null = event.getTag(TAG_KEY);
    if (tag) existingKeys.push(tag);
  }

  const toInsert = planInsertions(occurrences, existingKeys);
  let created = 0;
  let failed = 0;
  for (const o of toInsert) {
    try {
      createEvent(calendar, o);
      created++;
    } catch (e) {
      failed++;
      Logger.log(`insertRecurringEvents: failed to create ${o.key}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { planned: occurrences.length, skipped: occurrences.length - toInsert.length, created, failed };
}

/** 定期予定のカレンダー自動挿入。 */
export function insertRecurringEvents(): void {
  const r = runRecurringEvents(RECURRING_EVENTS_CONFIG, new Date());
  Logger.log(
    `insertRecurringEvents: planned=${r.planned} skipped=${r.skipped} created=${r.created} failed=${r.failed}`,
  );
  if (r.failed > 0) {
    // トリガー実行を失敗扱いにして通知させる（作成済みのものは次回スキップされる）
    throw new Error(`insertRecurringEvents: ${r.failed} event(s) failed to create`);
  }
}
