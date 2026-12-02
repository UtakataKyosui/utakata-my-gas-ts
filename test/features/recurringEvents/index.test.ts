import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insertRecurringEvents, runRecurringEvents } from '../../../src/features/recurringEvents/index';
import { TAG_KEY } from '../../../src/features/recurringEvents/schedule';

interface FakeEvent {
  title: string;
  start: Date;
  end: Date | undefined;
  allDay: boolean;
  options: Record<string, unknown> | undefined;
  tags: Map<string, string>;
  color: string | undefined;
}

/** 作成したイベントを保持し、getEvents で返す簡易カレンダー。 */
function fakeCalendar(opts: { failTitle?: string } = {}) {
  const events: FakeEvent[] = [];
  const wrap = (e: FakeEvent) => ({
    setTag: (k: string, v: string) => {
      e.tags.set(k, v);
    },
    // GAS 実行時と同じく、未設定のタグは null を返す
    getTag: (k: string) => e.tags.get(k) ?? null,
    setColor: (c: string) => {
      e.color = c;
    },
  });
  const push = (e: FakeEvent) => {
    if (e.title === opts.failTitle) throw new Error('quota');
    events.push(e);
    return wrap(e);
  };
  const calendar = {
    events,
    getEvents: vi.fn((start: Date, end: Date) =>
      events
        .filter((e) => e.start.getTime() < end.getTime() && (e.end ?? e.start).getTime() >= start.getTime())
        .map(wrap),
    ),
    createEvent: vi.fn((title: string, start: Date, end: Date, options?: Record<string, unknown>) =>
      push({ title, start, end, allDay: false, options, tags: new Map(), color: undefined }),
    ),
    createAllDayEvent: vi.fn((title: string, date: Date, options?: Record<string, unknown>) =>
      push({ title, start: date, end: undefined, allDay: true, options, tags: new Map(), color: undefined }),
    ),
  };
  return calendar;
}

const parts = (date: Date) => [
  date.getFullYear(),
  date.getMonth() + 1,
  date.getDate(),
  date.getHours(),
  date.getMinutes(),
];

// ローカル成分で組み立てるので、テスト実行環境の TZ に依存しない
const NOW = new Date(2026, 11, 3, 5, 0); // 2026-12-03 05:00（木）

let calendar: ReturnType<typeof fakeCalendar>;
const log = vi.fn();
const getCalendarById = vi.fn();

beforeEach(() => {
  calendar = fakeCalendar();
  log.mockReset();
  getCalendarById.mockReset();
  vi.stubGlobal('Logger', { log });
  vi.stubGlobal('CalendarApp', {
    getDefaultCalendar: () => calendar,
    getCalendarById,
    EventColor: { RED: '11', BLUE: '9' },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('runRecurringEvents', () => {
  const config = {
    daysAhead: 14,
    rules: [
      {
        id: 'mtg',
        title: '週次定例',
        recurrence: { type: 'weekly', weekdays: [1] },
        time: { start: '10:00', end: '10:30' },
        location: 'Room A',
      },
      {
        id: 'inv',
        title: '請求書処理',
        recurrence: { type: 'monthly', day: 'last' },
        time: { allDay: true },
        color: 'RED',
        description: 'memo',
      },
    ],
  } as const;

  it('creates timed and all-day events with tags, options and color', () => {
    const r = runRecurringEvents(config, NOW);
    expect(r).toEqual({ planned: 2, skipped: 0, created: 2, failed: 0 });

    // 期間は 12/3〜12/16 → 月曜 12/7・12/14 の 2 件。月末 12/31 は範囲外
    expect(calendar.events.map((e) => e.tags.get(TAG_KEY))).toEqual(['mtg@2026-12-07', 'mtg@2026-12-14']);
    const mtg = calendar.events[0];
    expect(mtg?.title).toBe('週次定例');
    expect(mtg?.allDay).toBe(false);
    expect(mtg && parts(mtg.start)).toEqual([2026, 12, 7, 10, 0]);
    expect(mtg?.end && parts(mtg.end)).toEqual([2026, 12, 7, 10, 30]);
    expect(mtg?.options).toEqual({ location: 'Room A' });
    expect(mtg?.color).toBeUndefined();
  });

  it('creates all-day events at local midnight with color', () => {
    runRecurringEvents({ ...config, daysAhead: 29 }, NOW);
    const inv = calendar.events.find((e) => e.title === '請求書処理');
    expect(inv?.allDay).toBe(true);
    expect(inv && parts(inv.start)).toEqual([2026, 12, 31, 0, 0]);
    expect(inv?.options).toEqual({ description: 'memo' });
    expect(inv?.color).toBe('11');
    expect(inv?.tags.get(TAG_KEY)).toBe('inv@2026-12-31');
  });

  it('queries existing events over exactly the expansion window', () => {
    runRecurringEvents(config, NOW);
    const [start, end] = calendar.getEvents.mock.calls[0] ?? [];
    expect(start && parts(start)).toEqual([2026, 12, 3, 0, 0]);
    expect(end && parts(end)).toEqual([2026, 12, 17, 0, 0]);
  });

  it('is idempotent across runs and ignores untagged events', () => {
    calendar.createEvent('手動の予定', new Date(2026, 11, 7, 10, 0), new Date(2026, 11, 7, 11, 0));
    runRecurringEvents(config, NOW);
    const second = runRecurringEvents(config, NOW);
    expect(second).toEqual({ planned: 2, skipped: 2, created: 0, failed: 0 });
    // 翌日実行: 期間が 1 日進み、新たに入った分だけ作られる
    const next = runRecurringEvents(config, new Date(2026, 11, 4, 5, 0));
    expect(next.created).toBe(0);
    expect(calendar.events.filter((e) => e.title === '週次定例')).toHaveLength(2);
  });

  it('uses getCalendarById when calendarId is set and fails if missing', () => {
    getCalendarById.mockReturnValueOnce(calendar);
    runRecurringEvents({ ...config, calendarId: 'cal@example.com' }, NOW);
    expect(getCalendarById).toHaveBeenCalledWith('cal@example.com');

    getCalendarById.mockReturnValueOnce(null);
    expect(() => runRecurringEvents({ ...config, calendarId: 'missing' }, NOW)).toThrow(/calendar not found/);
  });

  it('does not touch the calendar when the config is invalid', () => {
    const bad = {
      daysAhead: 7,
      rules: [{ id: 'x', title: 'x', recurrence: { type: 'daily' }, time: { start: '9', end: '10' } }],
    };
    expect(() => runRecurringEvents(bad as never, NOW)).toThrow(/time.start/);
    expect(calendar.getEvents).not.toHaveBeenCalled();
    expect(calendar.createEvent).not.toHaveBeenCalled();
  });

  it('continues after a failed creation and reports it', () => {
    calendar = fakeCalendar({ failTitle: '週次定例' });
    const r = runRecurringEvents({ ...config, daysAhead: 29 }, NOW);
    expect(r).toMatchObject({ created: 1, failed: 4 });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('failed to create mtg@2026-12-07'));
  });
});

describe('insertRecurringEvents', () => {
  it('runs with the default (sample) config without throwing', () => {
    expect(() => insertRecurringEvents()).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('insertRecurringEvents: planned='));
  });
});
