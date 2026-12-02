import { afterEach, describe, expect, it, vi } from 'vitest';
import { autoLabelNewMail, createGmailAppPort } from '../../../src/features/autoLabel/index';
import { type GmailPort, runAutoLabel } from '../../../src/features/autoLabel/runner';
import type { AutoLabelConfig } from '../../../src/features/autoLabel/types';

const baseConfig: AutoLabelConfig = {
  rules: [],
  lookback: '1d',
  maxThreadsPerRule: 500,
  maxThreadsPerRun: 1000,
  timeBudgetMs: 60_000,
};

function fakePort(opts: { labels?: string[]; results?: Record<string, number>; clock?: () => number } = {}) {
  const calls: string[] = [];
  const port: GmailPort<number> = {
    getUserLabelNames: () => opts.labels ?? [],
    createLabel: (name) => {
      calls.push(`create:${name}`);
    },
    search: (query, max) => {
      calls.push(`search:${query}:${max}`);
      const n = Math.min(opts.results?.[query] ?? 0, max);
      return Array.from({ length: n }, (_, i) => i);
    },
    addLabelToThreads: (label, threads) => {
      calls.push(`add:${label}:${threads.length}`);
    },
    now: opts.clock ?? (() => 0),
    log: () => {},
  };
  return { port, calls };
}

describe('runAutoLabel', () => {
  it('creates missing parent labels first, then labels threads in chunks of 100', () => {
    const q = 'from:a@x.com -label:p-c newer_than:1d';
    const { port, calls } = fakePort({ labels: [], results: { [q]: 250 } });
    const summary = runAutoLabel({ ...baseConfig, rules: [{ label: 'p/c', from: 'a@x.com' }] }, port);
    expect(calls).toEqual(['create:p', 'create:p/c', `search:${q}:500`, 'add:p/c:100', 'add:p/c:100', 'add:p/c:50']);
    expect(summary).toEqual({ labeled: { 'p/c': 250 }, created: ['p', 'p/c'], skipped: [], stoppedEarly: false });
  });

  it('does not create existing labels and skips rules without criteria', () => {
    const { port, calls } = fakePort({ labels: ['P', 'p/C'] });
    const summary = runAutoLabel({ ...baseConfig, rules: [{ label: 'p/c', to: 'me' }, { label: 'bad' }] }, port);
    expect(calls.filter((c) => c.startsWith('create:'))).toEqual([]);
    expect(calls.some((c) => c.includes('bad'))).toBe(false);
    expect(summary.skipped.map((s) => s.index)).toEqual([1]);
  });

  it('respects maxThreadsPerRun across rules', () => {
    const { port, calls } = fakePort({
      results: { 'from:a -label:A newer_than:1d': 80, 'from:b -label:B newer_than:1d': 80 },
    });
    const summary = runAutoLabel(
      {
        ...baseConfig,
        maxThreadsPerRule: 100,
        maxThreadsPerRun: 100,
        rules: [
          { label: 'A', from: 'a' },
          { label: 'B', from: 'b' },
          { label: 'C', from: 'c' },
        ],
      },
      port,
    );
    expect(calls).toContain('search:from:b -label:B newer_than:1d:20');
    expect(summary.labeled).toEqual({ A: 80, B: 20 });
    expect(summary.stoppedEarly).toBe(true);
    expect(calls.some((c) => c.startsWith('search:from:c'))).toBe(false);
  });

  it('stops when the time budget is exhausted', () => {
    let t = 0;
    const { port, calls } = fakePort({
      results: { 'from:a -label:A newer_than:1d': 10 },
      clock: () => {
        t += 30_000;
        return t;
      },
    });
    const summary = runAutoLabel(
      {
        ...baseConfig,
        timeBudgetMs: 60_000,
        rules: [
          { label: 'A', from: 'a' },
          { label: 'B', from: 'b' },
        ],
      },
      port,
    );
    expect(summary.stoppedEarly).toBe(true);
    expect(calls.some((c) => c.startsWith('search:from:b'))).toBe(false);
  });
});

describe('GmailApp adapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates missing labels and applies them via GmailApp', () => {
    const created: string[] = [];
    const addToThreads = vi.fn();
    const makeLabel = (name: string) => ({ getName: () => name, addToThreads });
    const search = vi.fn(() => [{ id: 1 }]);
    vi.stubGlobal('GmailApp', {
      getUserLabels: () => [makeLabel('通知')],
      createLabel: (name: string) => {
        created.push(name);
        return makeLabel(name);
      },
      search,
    });
    vi.stubGlobal('Logger', { log: vi.fn() });

    runAutoLabel(
      { ...baseConfig, maxThreadsPerRule: 50, rules: [{ label: '通知/GitHub', from: 'notifications@github.com' }] },
      createGmailAppPort(),
    );

    expect(created).toEqual(['通知/GitHub']);
    expect(search).toHaveBeenCalledWith('from:notifications@github.com -label:通知-GitHub newer_than:1d', 0, 50);
    expect(addToThreads).toHaveBeenCalledWith([{ id: 1 }]);
  });

  it('autoLabelNewMail runs with the shipped config without throwing', () => {
    vi.stubGlobal('GmailApp', {
      getUserLabels: () => [],
      createLabel: (name: string) => ({ getName: () => name, addToThreads: vi.fn() }),
      search: () => [],
    });
    vi.stubGlobal('Logger', { log: vi.fn() });
    expect(() => autoLabelNewMail()).not.toThrow();
  });
});
