import { describe, expect, it } from 'vitest';
import { formatDate } from '../../../src/features/recurringEvents/localDate';
import {
  expandOccurrences,
  type Occurrence,
  occurrenceKey,
  planInsertions,
  type RecurringEventRule,
  RecurringEventsConfigError,
  validateConfig,
  windowFrom,
} from '../../../src/features/recurringEvents/schedule';

const d = (year: number, month: number, day: number) => ({ year, month, day });

function expand(rules: RecurringEventRule[], today = d(2026, 12, 3), daysAhead = 28): Occurrence[] {
  return expandOccurrences({ daysAhead, rules }, windowFrom(today, daysAhead));
}

const dates = (os: Occurrence[]) => os.map((o) => formatDate(o.date));

const allDay = { allDay: true } as const;

describe('windowFrom', () => {
  it('covers today .. today+daysAhead-1 (end exclusive)', () => {
    expect(windowFrom(d(2026, 12, 3), 28)).toEqual({ start: d(2026, 12, 3), endExclusive: d(2026, 12, 31) });
  });
});

describe('expandOccurrences', () => {
  it('weekly: every Monday 10:00-10:30', () => {
    const os = expand([
      {
        id: 'mtg',
        title: '週次定例',
        recurrence: { type: 'weekly', weekdays: [1] },
        time: { start: '10:00', end: '10:30' },
      },
    ]);
    expect(dates(os)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
    expect(os[0]).toMatchObject({
      key: 'mtg@2026-12-07',
      title: '週次定例',
      timing: {
        allDay: false,
        start: { year: 2026, month: 12, day: 7, hour: 10, minute: 0 },
        end: { year: 2026, month: 12, day: 7, hour: 10, minute: 30 },
      },
    });
  });

  it('weekly: multiple weekdays, duplicated weekday yields one occurrence per date', () => {
    const os = expand(
      [{ id: 'w', title: 'w', recurrence: { type: 'weekly', weekdays: [2, 4, 2] }, time: allDay }],
      d(2026, 12, 3),
      7,
    );
    expect(dates(os)).toEqual(['2026-12-03', '2026-12-08']);
  });

  it('daily and weekdays', () => {
    const daily = expand([{ id: 'a', title: 'a', recurrence: { type: 'daily' }, time: allDay }], d(2026, 12, 3), 5);
    expect(dates(daily)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']);
    const weekdays = expand(
      [{ id: 'b', title: 'b', recurrence: { type: 'weekdays' }, time: allDay }],
      d(2026, 12, 3),
      7,
    );
    // 12/5(土) 12/6(日) を除く
    expect(dates(weekdays)).toEqual(['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09']);
  });

  it('monthly: day 1 across the month boundary', () => {
    const os = expand([{ id: 'inv', title: '請求書処理', recurrence: { type: 'monthly', day: 1 }, time: allDay }]);
    expect(dates(os)).toEqual([]); // 12/3〜12/30 には 1 日が無い
    const os2 = expand(
      [{ id: 'inv', title: '請求書処理', recurrence: { type: 'monthly', day: 1 }, time: allDay }],
      d(2026, 12, 3),
      60,
    );
    expect(dates(os2)).toEqual(['2027-01-01']);
    expect(os2[0]?.timing).toEqual({ allDay: true });
  });

  it('monthly: day 31 skips months without it; "last" is the last day of each month', () => {
    const rules: RecurringEventRule[] = [
      { id: 'd31', title: 'd31', recurrence: { type: 'monthly', day: 31 }, time: allDay },
      { id: 'last', title: 'last', recurrence: { type: 'monthly', day: 'last' }, time: allDay },
    ];
    const os = expand(rules, d(2028, 1, 1), 121); // 2028-01-01 .. 2028-04-30（閏年）
    expect(os.filter((o) => o.ruleId === 'd31').map((o) => formatDate(o.date))).toEqual(['2028-01-31', '2028-03-31']);
    expect(os.filter((o) => o.ruleId === 'last').map((o) => formatDate(o.date))).toEqual([
      '2028-01-31',
      '2028-02-29',
      '2028-03-31',
      '2028-04-30',
    ]);
    // 同じ日でもルールが違えばキーは別
    expect(new Set(os.map((o) => o.key)).size).toBe(os.length);
  });

  it('monthlyNthWeekday: 2nd Tuesday and last Friday', () => {
    const os = expand(
      [
        { id: 'tue2', title: 't', recurrence: { type: 'monthlyNthWeekday', nth: 2, weekday: 2 }, time: allDay },
        { id: 'friL', title: 'f', recurrence: { type: 'monthlyNthWeekday', nth: -1, weekday: 5 }, time: allDay },
        { id: 'tue5', title: 't5', recurrence: { type: 'monthlyNthWeekday', nth: 5, weekday: 2 }, time: allDay },
      ],
      d(2026, 12, 1),
      62,
    );
    expect(os.filter((o) => o.ruleId === 'tue2').map((o) => formatDate(o.date))).toEqual(['2026-12-08', '2027-01-12']);
    expect(os.filter((o) => o.ruleId === 'friL').map((o) => formatDate(o.date))).toEqual(['2026-12-25', '2027-01-29']);
    // 第5火曜は 2026-12-29 のみ（2027-01 は火曜が4回なのでスキップ）
    expect(os.filter((o) => o.ruleId === 'tue5').map((o) => formatDate(o.date))).toEqual(['2026-12-29']);
  });

  it('window boundary: includes today, excludes today+daysAhead', () => {
    const os = expand([{ id: 'a', title: 'a', recurrence: { type: 'daily' }, time: allDay }], d(2026, 12, 3), 28);
    expect(os).toHaveLength(28);
    expect(formatDate(os[0]?.date ?? d(0, 1, 1))).toBe('2026-12-03');
    expect(formatDate(os[27]?.date ?? d(0, 1, 1))).toBe('2026-12-30');
  });

  it('from / until / excludeDates / enabled', () => {
    const os = expand(
      [
        {
          id: 'a',
          title: 'a',
          recurrence: { type: 'daily' },
          time: allDay,
          from: '2026-12-05',
          until: '2026-12-08',
          excludeDates: ['2026-12-06'],
        },
        { id: 'off', title: 'off', recurrence: { type: 'daily' }, time: allDay, enabled: false },
      ],
      d(2026, 12, 3),
      10,
    );
    expect(dates(os)).toEqual(['2026-12-05', '2026-12-07', '2026-12-08']);
  });

  it('end <= start means the event ends the next day', () => {
    const os = expand(
      [{ id: 'night', title: 'n', recurrence: { type: 'daily' }, time: { start: '23:00', end: '01:00' } }],
      d(2026, 12, 31),
      1,
    );
    expect(os[0]?.timing).toEqual({
      allDay: false,
      start: { year: 2026, month: 12, day: 31, hour: 23, minute: 0 },
      end: { year: 2027, month: 1, day: 1, hour: 1, minute: 0 },
    });
  });

  it('orders by date, then by rule definition order', () => {
    const os = expand(
      [
        { id: 'b', title: 'b', recurrence: { type: 'daily' }, time: allDay },
        { id: 'a', title: 'a', recurrence: { type: 'daily' }, time: allDay },
      ],
      d(2026, 12, 3),
      2,
    );
    expect(os.map((o) => o.key)).toEqual(['b@2026-12-03', 'a@2026-12-03', 'b@2026-12-04', 'a@2026-12-04']);
  });
});

describe('validateConfig', () => {
  const ok: RecurringEventRule = { id: 'ok', title: 'ok', recurrence: { type: 'daily' }, time: allDay };

  it('accepts a valid config', () => {
    expect(() => validateConfig({ daysAhead: 28, rules: [ok] })).not.toThrow();
  });

  it('collects all problems before throwing', () => {
    const bad = {
      daysAhead: 0,
      rules: [
        ok,
        { ...ok }, // duplicate id
        { id: 'bad id', title: '', recurrence: { type: 'monthly', day: 32 }, time: { start: '25:00', end: '10:00' } },
        { id: 'w', title: 'w', recurrence: { type: 'weekly', weekdays: [7] }, time: allDay, from: '2026-02-30' },
        { id: 'c', title: 'c', recurrence: { type: 'daily' }, time: allDay, color: 'PINK' },
      ],
    } as unknown as Parameters<typeof validateConfig>[0];
    let error: unknown;
    try {
      validateConfig(bad);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(RecurringEventsConfigError);
    const problems = (error as RecurringEventsConfigError).problems.join('\n');
    for (const fragment of [
      'daysAhead',
      'duplicate id',
      'id must match',
      'title is empty',
      'monthly.day',
      'time.start',
      'invalid weekday 7',
      'from must be',
      'unknown color PINK',
    ]) {
      expect(problems).toContain(fragment);
    }
  });

  it('validates disabled rules too', () => {
    expect(() =>
      validateConfig({ daysAhead: 1, rules: [{ ...ok, time: { start: 'x', end: 'y' }, enabled: false }] }),
    ).toThrow(RecurringEventsConfigError);
  });
});

describe('planInsertions', () => {
  const os = expand([{ id: 'a', title: 'a', recurrence: { type: 'daily' }, time: allDay }], d(2026, 12, 3), 3);

  it('skips occurrences whose key already exists', () => {
    const plan = planInsertions(os, [occurrenceKey('a', d(2026, 12, 4)), 'unrelated@2026-12-03']);
    expect(plan.map((o) => o.key)).toEqual(['a@2026-12-03', 'a@2026-12-05']);
  });

  it('is idempotent: everything existing -> nothing to insert', () => {
    expect(
      planInsertions(
        os,
        os.map((o) => o.key),
      ),
    ).toEqual([]);
  });

  it('dedupes repeated keys within the same run', () => {
    const first = os[0];
    if (!first) throw new Error('fixture');
    expect(planInsertions([first, first, ...os], []).map((o) => o.key)).toEqual(os.map((o) => o.key));
  });
});
