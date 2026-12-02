/**
 * タイムゾーンに依存しない「暦の日付」と「時刻」を扱う純粋関数群。
 *
 * GAS の Date はスクリプトのタイムゾーン（appsscript.json の Asia/Tokyo）を
 * ローカル時刻として振る舞う。日付計算を Date のまま行うと実行環境の TZ に結果が左右されるため、
 * このモジュールでは年月日を素のオブジェクトとして持ち、曜日計算や日の加算は
 * Date.UTC / getUTC* だけで行う（UTC には夏時間も TZ オフセットもないので結果が環境に依存しない）。
 * Date への変換は CalendarApp を呼ぶアダプタ（index.ts）でだけ `new Date(y, m - 1, d, h, mi)` として行う。
 */

/** 暦の日付。month は 1〜12。 */
export interface LocalDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** 時刻（分単位）。hour は 0〜23。 */
export interface LocalTime {
  readonly hour: number;
  readonly minute: number;
}

export interface LocalDateTime extends LocalDate, LocalTime {}

/** 0=日曜 … 6=土曜（Date#getDay と同じ）。 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toUtcMs(date: LocalDate): number {
  return Date.UTC(date.year, date.month - 1, date.day);
}

function fromUtcMs(ms: number): LocalDate {
  const d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromUtcMs(toUtcMs(date) + days * MS_PER_DAY);
}

export function dayOfWeek(date: LocalDate): Weekday {
  return new Date(toUtcMs(date)).getUTCDay() as Weekday;
}

export function daysInMonth(year: number, month: number): number {
  // 翌月の 0 日 = 当月末日
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** a < b なら負、等しければ 0、a > b なら正。 */
export function compareDates(a: LocalDate, b: LocalDate): number {
  return toUtcMs(a) - toUtcMs(b);
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** `YYYY-MM-DD` */
export function formatDate(date: LocalDate): string {
  return `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`;
}

/** `YYYY-MM-DD` を厳密に解釈する。存在しない日付（2月30日など）は undefined。 */
export function parseDate(text: string): LocalDate | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
  return { year, month, day };
}

/** `HH:mm`（00:00〜23:59）を解釈する。不正なら undefined。 */
export function parseTime(text: string): LocalTime | undefined {
  const m = /^(\d{2}):(\d{2})$/.exec(text);
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return undefined;
  return { hour, minute };
}

export function compareTimes(a: LocalTime, b: LocalTime): number {
  return a.hour * 60 + a.minute - (b.hour * 60 + b.minute);
}

/**
 * Date のローカル成分（実行環境 TZ = GAS ではスクリプトの TZ）から暦の日付を取り出す。
 * 「今日」の決定にだけ使う。
 */
export function localDateOf(date: Date): LocalDate {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/** ローカル成分で Date を組み立てる（GAS ではスクリプトの TZ の壁時計時刻になる）。 */
export function toDate(date: LocalDate, time: LocalTime = { hour: 0, minute: 0 }): Date {
  return new Date(date.year, date.month - 1, date.day, time.hour, time.minute, 0, 0);
}
