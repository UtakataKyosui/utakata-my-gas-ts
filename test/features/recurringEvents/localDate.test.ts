import { describe, expect, it } from 'vitest';
import {
  addDays,
  compareDates,
  dayOfWeek,
  daysInMonth,
  formatDate,
  localDateOf,
  parseDate,
  parseTime,
  toDate,
} from '../../../src/features/recurringEvents/localDate';

const d = (year: number, month: number, day: number) => ({ year, month, day });

describe('localDate', () => {
  it('addDays crosses month and year boundaries', () => {
    expect(addDays(d(2026, 1, 31), 1)).toEqual(d(2026, 2, 1));
    expect(addDays(d(2026, 12, 31), 1)).toEqual(d(2027, 1, 1));
    expect(addDays(d(2028, 2, 28), 1)).toEqual(d(2028, 2, 29));
    expect(addDays(d(2026, 3, 1), -1)).toEqual(d(2026, 2, 28));
    expect(addDays(d(2026, 12, 3), 28)).toEqual(d(2026, 12, 31));
  });

  it('dayOfWeek is 0=Sun..6=Sat', () => {
    expect(dayOfWeek(d(2026, 12, 3))).toBe(4); // Thu
    expect(dayOfWeek(d(2026, 12, 6))).toBe(0); // Sun
    expect(dayOfWeek(d(2026, 12, 7))).toBe(1); // Mon
  });

  it('daysInMonth handles leap years', () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it('parseDate is strict', () => {
    expect(parseDate('2026-02-28')).toEqual(d(2026, 2, 28));
    expect(parseDate('2026-02-29')).toBeUndefined();
    expect(parseDate('2026-13-01')).toBeUndefined();
    expect(parseDate('2026-1-1')).toBeUndefined();
    expect(formatDate(d(2026, 1, 5))).toBe('2026-01-05');
  });

  it('parseTime accepts HH:mm only', () => {
    expect(parseTime('09:30')).toEqual({ hour: 9, minute: 30 });
    expect(parseTime('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(parseTime('24:00')).toBeUndefined();
    expect(parseTime('9:30')).toBeUndefined();
  });

  it('compareDates orders dates', () => {
    expect(compareDates(d(2026, 1, 1), d(2026, 1, 2))).toBeLessThan(0);
    expect(compareDates(d(2026, 1, 2), d(2026, 1, 2))).toBe(0);
  });

  it('toDate / localDateOf round-trip via local components (TZ independent)', () => {
    const date = toDate(d(2026, 12, 31), { hour: 10, minute: 30 });
    expect([date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()]).toEqual([
      2026, 12, 31, 10, 30,
    ]);
    expect(localDateOf(date)).toEqual(d(2026, 12, 31));
  });
});
