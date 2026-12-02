/**
 * 定期予定ルールの型と、発生日時の展開・重複判定を行う純粋関数群。
 * GAS サービスには一切触れない（CalendarApp 呼び出しは index.ts）。
 */
import {
  addDays,
  compareDates,
  compareTimes,
  dayOfWeek,
  daysInMonth,
  formatDate,
  type LocalDate,
  type LocalDateTime,
  type LocalTime,
  parseDate,
  parseTime,
  type Weekday,
} from './localDate';

/** 挿入したイベントに setTag するキー。値は {@link occurrenceKey}。 */
export const TAG_KEY = 'recurringEventKey';

/** CalendarApp.EventColor の名前。 */
export type EventColorName =
  | 'PALE_BLUE'
  | 'PALE_GREEN'
  | 'MAUVE'
  | 'PALE_RED'
  | 'YELLOW'
  | 'ORANGE'
  | 'CYAN'
  | 'GRAY'
  | 'BLUE'
  | 'GREEN'
  | 'RED';

const EVENT_COLOR_NAMES: readonly string[] = [
  'PALE_BLUE',
  'PALE_GREEN',
  'MAUVE',
  'PALE_RED',
  'YELLOW',
  'ORANGE',
  'CYAN',
  'GRAY',
  'BLUE',
  'GREEN',
  'RED',
];

/** 繰り返しの種類。 */
export type Recurrence =
  /** 毎日 */
  | { readonly type: 'daily' }
  /** 平日（月〜金）。祝日は考慮しない。 */
  | { readonly type: 'weekdays' }
  /** 毎週の指定曜日（0=日 … 6=土） */
  | { readonly type: 'weekly'; readonly weekdays: readonly Weekday[] }
  /**
   * 毎月の指定日。'last' は月末日。
   * 29〜31 を指定してその日が存在しない月はスキップする（月末に寄せたい場合は 'last'）。
   */
  | { readonly type: 'monthly'; readonly day: number | 'last' }
  /** 毎月の第 n 曜日。nth=-1 は最終週。nth=5 で第5曜日が無い月はスキップ。 */
  | { readonly type: 'monthlyNthWeekday'; readonly nth: 1 | 2 | 3 | 4 | 5 | -1; readonly weekday: Weekday };

/** 終日、または `HH:mm` の開始・終了時刻。end <= start なら翌日に終わるものとして扱う。 */
export type EventTime = { readonly allDay: true } | { readonly start: string; readonly end: string };

export interface RecurringEventRule {
  /** ルールを一意に識別する ID（英数字・`_`・`-`・`.`）。挿入済み判定のキーに使うので、運用開始後は変えない。 */
  readonly id: string;
  readonly title: string;
  readonly recurrence: Recurrence;
  readonly time: EventTime;
  readonly description?: string;
  readonly location?: string;
  readonly color?: EventColorName;
  /** この日以降だけ生成（`YYYY-MM-DD`、含む） */
  readonly from?: string;
  /** この日まで生成（`YYYY-MM-DD`、含む） */
  readonly until?: string;
  /** 生成しない日（`YYYY-MM-DD`） */
  readonly excludeDates?: readonly string[];
  /** false で無効化（既定 true） */
  readonly enabled?: boolean;
}

export interface RecurringEventsConfig {
  /** 挿入先カレンダー ID。省略時はデフォルトカレンダー。 */
  readonly calendarId?: string;
  /** 今日を含めて何日分を生成するか（今日〜今日+daysAhead-1）。 */
  readonly daysAhead: number;
  readonly rules: readonly RecurringEventRule[];
}

export type OccurrenceTiming =
  | { readonly allDay: true }
  | { readonly allDay: false; readonly start: LocalDateTime; readonly end: LocalDateTime };

/** ルールから展開された 1 回分の予定。 */
export interface Occurrence {
  readonly key: string;
  readonly ruleId: string;
  readonly title: string;
  readonly date: LocalDate;
  readonly timing: OccurrenceTiming;
  readonly description?: string;
  readonly location?: string;
  readonly color?: EventColorName;
}

/** 展開対象期間。start を含み endExclusive を含まない。 */
export interface DateWindow {
  readonly start: LocalDate;
  readonly endExclusive: LocalDate;
}

/** 検証・正規化済みのルール（内部表現）。 */
interface NormalizedRule {
  readonly rule: RecurringEventRule;
  readonly time:
    | { readonly allDay: true }
    | { readonly allDay: false; readonly start: LocalTime; readonly end: LocalTime };
  readonly from?: LocalDate;
  readonly until?: LocalDate;
  readonly excluded: ReadonlySet<string>;
}

const RULE_ID_PATTERN = /^[A-Za-z0-9_.-]+$/;

function isWeekday(value: unknown): value is Weekday {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6;
}

export class RecurringEventsConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid recurringEvents config:\n- ${problems.join('\n- ')}`);
    this.name = 'RecurringEventsConfigError';
  }
}

function validateRecurrence(recurrence: Recurrence, where: string, problems: string[]): void {
  switch (recurrence.type) {
    case 'daily':
    case 'weekdays':
      return;
    case 'weekly':
      if (recurrence.weekdays.length === 0) problems.push(`${where}: weekly.weekdays is empty`);
      for (const w of recurrence.weekdays) {
        if (!isWeekday(w)) problems.push(`${where}: weekly.weekdays contains invalid weekday ${String(w)} (0-6)`);
      }
      return;
    case 'monthly': {
      const { day } = recurrence;
      if (day !== 'last' && !(Number.isInteger(day) && day >= 1 && day <= 31)) {
        problems.push(`${where}: monthly.day must be 1-31 or 'last' (got ${String(day)})`);
      }
      return;
    }
    case 'monthlyNthWeekday': {
      const { nth, weekday } = recurrence;
      if (!([1, 2, 3, 4, 5, -1] as const).some((n) => n === nth)) {
        problems.push(`${where}: monthlyNthWeekday.nth must be 1-5 or -1 (got ${String(nth)})`);
      }
      if (!isWeekday(weekday))
        problems.push(`${where}: monthlyNthWeekday.weekday must be 0-6 (got ${String(weekday)})`);
      return;
    }
    default: {
      const unknown: { type?: unknown } = recurrence;
      problems.push(`${where}: unknown recurrence type ${String(unknown.type)}`);
    }
  }
}

function normalizeRule(rule: RecurringEventRule, where: string, problems: string[]): NormalizedRule | undefined {
  const before = problems.length;
  if (!rule.title) problems.push(`${where}: title is empty`);
  validateRecurrence(rule.recurrence, where, problems);

  let time: NormalizedRule['time'] = { allDay: true };
  if (!('allDay' in rule.time && rule.time.allDay === true)) {
    const t = rule.time as { start?: unknown; end?: unknown };
    const start = typeof t.start === 'string' ? parseTime(t.start) : undefined;
    const end = typeof t.end === 'string' ? parseTime(t.end) : undefined;
    if (!start) problems.push(`${where}: time.start must be HH:mm (got ${String(t.start)})`);
    if (!end) problems.push(`${where}: time.end must be HH:mm (got ${String(t.end)})`);
    if (start && end) time = { allDay: false, start, end };
  }

  const from = rule.from === undefined ? undefined : parseDate(rule.from);
  if (rule.from !== undefined && !from) problems.push(`${where}: from must be YYYY-MM-DD (got ${rule.from})`);
  const until = rule.until === undefined ? undefined : parseDate(rule.until);
  if (rule.until !== undefined && !until) problems.push(`${where}: until must be YYYY-MM-DD (got ${rule.until})`);

  const excluded = new Set<string>();
  for (const text of rule.excludeDates ?? []) {
    const d = parseDate(text);
    if (d) excluded.add(formatDate(d));
    else problems.push(`${where}: excludeDates contains invalid date ${text}`);
  }

  if (rule.color !== undefined && EVENT_COLOR_NAMES.indexOf(rule.color) === -1) {
    problems.push(`${where}: unknown color ${String(rule.color)}`);
  }

  if (problems.length > before) return undefined;
  return { rule, time, from, until, excluded };
}

/**
 * 設定全体を検証する。問題があれば副作用の前にまとめて投げる（中途半端な挿入を避けるため）。
 */
function normalizeConfig(config: RecurringEventsConfig): NormalizedRule[] {
  const problems: string[] = [];
  if (!Number.isInteger(config.daysAhead) || config.daysAhead < 1 || config.daysAhead > 366) {
    problems.push(`daysAhead must be an integer 1-366 (got ${String(config.daysAhead)})`);
  }
  const seen = new Set<string>();
  const normalized: NormalizedRule[] = [];
  config.rules.forEach((rule, i) => {
    const where = `rules[${i}]${rule.id ? ` (${rule.id})` : ''}`;
    if (!rule.id || !RULE_ID_PATTERN.test(rule.id)) {
      problems.push(`${where}: id must match ${String(RULE_ID_PATTERN)}`);
    } else if (seen.has(rule.id)) {
      problems.push(`${where}: duplicate id`);
    } else {
      seen.add(rule.id);
    }
    const n = normalizeRule(rule, where, problems);
    if (n && rule.enabled !== false) normalized.push(n);
  });
  if (problems.length > 0) throw new RecurringEventsConfigError(problems);
  return normalized;
}

/** 設定を検証する。問題があれば {@link RecurringEventsConfigError} を投げる。 */
export function validateConfig(config: RecurringEventsConfig): void {
  normalizeConfig(config);
}

/** 今日から daysAhead 日分（今日を含む）の期間。展開と既存イベント取得の両方でこれを使う。 */
export function windowFrom(today: LocalDate, daysAhead: number): DateWindow {
  return { start: today, endExclusive: addDays(today, daysAhead) };
}

/** 日付がルールの繰り返しに該当するか。 */
export function matchesRecurrence(recurrence: Recurrence, date: LocalDate): boolean {
  const dow = dayOfWeek(date);
  switch (recurrence.type) {
    case 'daily':
      return true;
    case 'weekdays':
      return dow >= 1 && dow <= 5;
    case 'weekly':
      return recurrence.weekdays.indexOf(dow) !== -1;
    case 'monthly':
      return recurrence.day === 'last' ? date.day === daysInMonth(date.year, date.month) : date.day === recurrence.day;
    case 'monthlyNthWeekday':
      if (dow !== recurrence.weekday) return false;
      return recurrence.nth === -1
        ? date.day + 7 > daysInMonth(date.year, date.month)
        : Math.ceil(date.day / 7) === recurrence.nth;
    default:
      return false;
  }
}

/** タグ値（重複判定キー）: `<ruleId>@<YYYY-MM-DD>` */
export function occurrenceKey(ruleId: string, date: LocalDate): string {
  return `${ruleId}@${formatDate(date)}`;
}

function toOccurrence(n: NormalizedRule, date: LocalDate): Occurrence {
  const { rule, time } = n;
  let timing: OccurrenceTiming;
  if (time.allDay) {
    timing = { allDay: true };
  } else {
    const endDate = compareTimes(time.end, time.start) <= 0 ? addDays(date, 1) : date;
    timing = { allDay: false, start: { ...date, ...time.start }, end: { ...endDate, ...time.end } };
  }
  return {
    key: occurrenceKey(rule.id, date),
    ruleId: rule.id,
    title: rule.title,
    date,
    timing,
    description: rule.description,
    location: rule.location,
    color: rule.color,
  };
}

/**
 * 期間内（window.start 以上 window.endExclusive 未満）の発生を、日付順・ルール定義順で列挙する。
 * 設定が不正なら {@link RecurringEventsConfigError} を投げる。
 */
export function expandOccurrences(config: RecurringEventsConfig, window: DateWindow): Occurrence[] {
  const rules = normalizeConfig(config);
  const result: Occurrence[] = [];
  for (let date = window.start; compareDates(date, window.endExclusive) < 0; date = addDays(date, 1)) {
    for (const n of rules) {
      if (n.from && compareDates(date, n.from) < 0) continue;
      if (n.until && compareDates(date, n.until) > 0) continue;
      if (n.excluded.has(formatDate(date))) continue;
      if (matchesRecurrence(n.rule.recurrence, date)) result.push(toOccurrence(n, date));
    }
  }
  return result;
}

/**
 * まだカレンダーに無い発生だけを返す。existingKeys は既存イベントの TAG_KEY の値。
 * 同じキーが複数回現れても 1 件にまとめる。
 */
export function planInsertions(occurrences: readonly Occurrence[], existingKeys: Iterable<string>): Occurrence[] {
  const done = new Set(existingKeys);
  const result: Occurrence[] = [];
  for (const o of occurrences) {
    if (done.has(o.key)) continue;
    done.add(o.key);
    result.push(o);
  }
  return result;
}
