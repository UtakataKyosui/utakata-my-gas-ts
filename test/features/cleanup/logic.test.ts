import { describe, expect, it } from 'vitest';
import { CLEANUP_CONFIG } from '../../../src/features/cleanup/config';
import {
  buildQuery,
  chunk,
  createTimeBudget,
  DEFAULT_PROTECT_QUERY,
  resolveConfig,
  validateRule,
} from '../../../src/features/cleanup/logic';

describe('buildQuery', () => {
  it('combines structured fields and appends protection terms', () => {
    expect(buildQuery({ name: 'n', label: 'Newsletter', olderThanDays: 30 })).toBe(
      'label:"Newsletter" older_than:30d -is:starred -is:important -in:chats',
    );
    expect(buildQuery({ name: 'p', category: 'promotions', readOnly: true, olderThanDays: 14 })).toBe(
      'category:promotions older_than:14d -is:unread -is:starred -is:important -in:chats',
    );
  });

  it('wraps raw query in parentheses', () => {
    expect(buildQuery({ name: 'r', from: 'noreply@example.com', query: 'older_than:7d' }, ['-is:starred'])).toBe(
      'from:(noreply@example.com) (older_than:7d) -is:starred',
    );
  });

  it('respects custom protectQuery and does not duplicate terms', () => {
    expect(buildQuery({ name: 'x', label: 'A', olderThanDays: 1, readOnly: true }, ['-is:unread', '-label:Keep'])).toBe(
      'label:"A" older_than:1d -is:unread -label:Keep',
    );
    expect(buildQuery({ name: 'x', label: 'A', olderThanDays: 1 }, [])).toBe('label:"A" older_than:1d');
  });
});

describe('validateRule', () => {
  it('accepts reasonable rules', () => {
    expect(validateRule({ name: 'a', label: 'Newsletter', olderThanDays: 30 })).toEqual([]);
    expect(validateRule({ name: 'b', query: 'from:noreply@example.com older_than:7d' })).toEqual([]);
    expect(validateRule({ name: 'c', query: 'from:a OR from:b', olderThanDays: 7 })).toEqual([]);
    expect(validateRule({ name: 'd', from: 'x@example.com', query: 'before:2024/01/01' })).toEqual([]);
  });

  it('rejects empty rules', () => {
    expect(validateRule({ name: 'e' }).join()).toMatch(/no conditions/);
    expect(validateRule({ name: 'e', query: '   ' }).join()).toMatch(/no conditions/);
  });

  it('rejects rules without a time condition', () => {
    expect(validateRule({ name: 'e', label: 'Newsletter' }).join()).toMatch(/no time condition/);
    expect(validateRule({ name: 'e', query: 'from:noreply@example.com' }).join()).toMatch(/no time condition/);
  });

  it('rejects overly broad rules (time condition only)', () => {
    expect(validateRule({ name: 'e', olderThanDays: 30 }).join()).toMatch(/too broad/);
    expect(validateRule({ name: 'e', query: 'older_than:30d' }).join()).toMatch(/too broad/);
  });

  it('requires olderThanDays when the query uses OR / braces', () => {
    expect(validateRule({ name: 'e', query: 'label:a OR older_than:7d' }).join()).toMatch(/olderThanDays/);
    expect(validateRule({ name: 'e', query: '{from:a from:b} older_than:7d' }).join()).toMatch(/olderThanDays/);
  });

  it('rejects invalid numbers and dangerous scopes', () => {
    expect(validateRule({ name: 'e', label: 'a', olderThanDays: 0 }).join()).toMatch(/olderThanDays must be/);
    expect(validateRule({ name: 'e', label: 'a', olderThanDays: 1.5 }).join()).toMatch(/olderThanDays must be/);
    expect(validateRule({ name: 'e', label: 'a', olderThanDays: 3, maxThreads: 0 }).join()).toMatch(/maxThreads/);
    expect(validateRule({ name: 'e', query: 'in:anywhere from:a', olderThanDays: 3 }).join()).toMatch(/must not/);
    expect(validateRule({ name: 'e', query: 'is:starred from:a', olderThanDays: 3 }).join()).toMatch(/must not/);
    expect(validateRule({ name: 'e', query: '-is:starred from:a', olderThanDays: 3 })).toEqual([]);
  });

  it('sample config rules are all valid', () => {
    for (const rule of CLEANUP_CONFIG.rules) expect(validateRule(rule), rule.name).toEqual([]);
  });
});

describe('resolveConfig', () => {
  it('defaults to dry-run unless dryRun is explicitly false', () => {
    expect(resolveConfig({ rules: [] }).dryRun).toBe(true);
    expect(resolveConfig({ dryRun: true, rules: [] }).dryRun).toBe(true);
    expect(resolveConfig({ dryRun: false, rules: [] }).dryRun).toBe(false);
  });

  it('fills defaults and ignores invalid limits', () => {
    const c = resolveConfig({ rules: [], maxThreadsTotal: -1, maxThreadsPerRule: 10 });
    expect(c.protectQuery).toEqual(DEFAULT_PROTECT_QUERY);
    expect(c.maxThreadsTotal).toBe(2000);
    expect(c.maxThreadsPerRule).toBe(10);
    expect(c.timeBudgetMs).toBeLessThan(6 * 60 * 1000);
  });

  it('treats only an explicit dryRun: false as a real run', () => {
    expect(resolveConfig({ rules: [] }).dryRun).toBe(true);
    expect(resolveConfig({ dryRun: true, rules: [] }).dryRun).toBe(true);
    expect(resolveConfig({ dryRun: false, rules: [] }).dryRun).toBe(false);
  });
});

describe('chunk', () => {
  it('splits into batches of 100 by default', () => {
    const items = Array.from({ length: 250 }, (_, i) => i);
    const batches = chunk(items);
    expect(batches.map((b) => b.length)).toEqual([100, 100, 50]);
    expect(batches.flat()).toEqual(items);
  });

  it('handles empty input and exact multiples', () => {
    expect(chunk([])).toEqual([]);
    expect(chunk([1, 2, 3, 4], 2)).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(() => chunk([1], 0)).toThrow();
  });
});

describe('createTimeBudget', () => {
  it('reports exhaustion based on elapsed time', () => {
    let t = 1000;
    const budget = createTimeBudget(500, () => t);
    expect(budget.isExhausted()).toBe(false);
    t = 1499;
    expect(budget.elapsed()).toBe(499);
    expect(budget.isExhausted()).toBe(false);
    t = 1500;
    expect(budget.isExhausted()).toBe(true);
  });
});
