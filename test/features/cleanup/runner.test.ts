import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLEANUP_CONFIG } from '../../../src/features/cleanup/config';
import { cleanupMail, runCleanupWithConfig } from '../../../src/features/cleanup/index';
import { type MailAdapter, runCleanup, type ThreadLike } from '../../../src/features/cleanup/runner';
import type { CleanupConfig } from '../../../src/features/cleanup/types';

interface FakeThread extends ThreadLike {
  id: string;
}

function makeThreads(n: number, prefix = 't', opts: { starredEvery?: number } = {}): FakeThread[] {
  return Array.from({ length: n }, (_, i) => {
    const starred = opts.starredEvery !== undefined && i % opts.starredEvery === 0;
    return {
      id: `${prefix}${i}`,
      getId: () => `${prefix}${i}`,
      getFirstMessageSubject: () => `subject ${prefix}${i}`,
      hasStarredMessages: () => starred,
      isImportant: () => false,
    };
  });
}

/** クエリ → スレッド一覧のメールボックス。ゴミ箱へ移動したスレッドは検索結果から消える。 */
function fakeMailbox(byQuery: (q: string) => FakeThread[]) {
  const trashed = new Set<string>();
  const search = vi.fn((q: string, start: number, max: number) =>
    byQuery(q)
      .filter((t) => !trashed.has(t.id))
      .slice(start, start + max),
  );
  const moveToTrash = vi.fn((threads: FakeThread[]) => {
    if (threads.length > 100) throw new Error('batch too large');
    for (const t of threads) trashed.add(t.id);
  });
  const adapter: MailAdapter<FakeThread> = { search, moveToTrash };
  return { adapter, search, moveToTrash, trashed };
}

const rule = { name: 'news', label: 'Newsletter', olderThanDays: 30 };

describe('runCleanup', () => {
  it('dry-run (default) never moves threads and logs count and subjects', () => {
    const box = fakeMailbox(() => makeThreads(250));
    const log = vi.fn();
    const result = runCleanup({ rules: [rule] }, box.adapter, { log });
    expect(result.dryRun).toBe(true);
    expect(result.total).toBe(250);
    expect(box.moveToTrash).not.toHaveBeenCalled();
    // dry-run ではページング（start が進む）
    expect(box.search.mock.calls.map((c) => c[1])).toEqual([0, 100, 200]);
    const lines = log.mock.calls.map((c) => c[0] as string);
    expect(lines.some((l) => l.includes('[DRY-RUN]') && l.includes('threads=250'))).toBe(true);
    expect(lines.filter((l) => l.includes('- subject')).length).toBe(5);
  });

  it('moves threads in batches of at most 100 when dryRun is false', () => {
    const box = fakeMailbox(() => makeThreads(250));
    const result = runCleanup({ dryRun: false, rules: [rule] }, box.adapter);
    expect(result.total).toBe(250);
    expect(box.trashed.size).toBe(250);
    for (const call of box.moveToTrash.mock.calls) expect(call[0].length).toBeLessThanOrEqual(100);
  });

  it('passes protection terms in the query', () => {
    const box = fakeMailbox(() => []);
    runCleanup({ rules: [rule] }, box.adapter);
    expect(box.search.mock.calls[0]?.[0]).toBe('label:"Newsletter" older_than:30d -is:starred -is:important -in:chats');
  });

  it('skips starred/important threads even if search returns them', () => {
    const box = fakeMailbox(() => makeThreads(150, 't', { starredEvery: 2 }));
    const result = runCleanup({ dryRun: false, rules: [rule] }, box.adapter);
    expect(result.total).toBe(75);
    expect(result.rules[0]?.skippedProtected).toBe(75);
    for (const id of box.trashed) expect(Number(id.slice(1)) % 2).toBe(1);
  });

  it('rejects invalid rules without searching', () => {
    const box = fakeMailbox(() => makeThreads(5));
    const log = vi.fn();
    const result = runCleanup(
      { dryRun: false, rules: [{ name: 'bad', label: 'X' }, { name: 'empty' }, { name: 'broad', olderThanDays: 1 }] },
      box.adapter,
      { log },
    );
    expect(box.search).not.toHaveBeenCalled();
    expect(box.moveToTrash).not.toHaveBeenCalled();
    expect(result.rules.every((r) => r.error !== undefined)).toBe(true);
  });

  it('skips disabled rules', () => {
    const box = fakeMailbox(() => makeThreads(5));
    const result = runCleanup({ rules: [{ ...rule, enabled: false }] }, box.adapter);
    expect(box.search).not.toHaveBeenCalled();
    expect(result.rules).toEqual([]);
  });

  it('enforces per-rule and total limits', () => {
    const box = fakeMailbox((q) => makeThreads(300, q.includes('A') ? 'a' : 'b'));
    const config: CleanupConfig = {
      dryRun: false,
      maxThreadsPerRule: 120,
      maxThreadsTotal: 200,
      rules: [
        { name: 'A', label: 'A', olderThanDays: 1 },
        { name: 'B', label: 'B', olderThanDays: 1, maxThreads: 150 },
        { name: 'C', label: 'C', olderThanDays: 1 },
      ],
    };
    const result = runCleanup(config, box.adapter);
    expect(result.rules.map((r) => r.matched)).toEqual([120, 80]);
    expect(result.total).toBe(200);
    expect(result.truncated).toBe(true);
    expect(box.trashed.size).toBe(200);
  });

  it('stops when the time budget is exhausted', () => {
    let t = 0;
    const box = fakeMailbox(() => makeThreads(500));
    box.search.mockImplementation((_q, start, max) => {
      t += 1000;
      return makeThreads(500).slice(start, start + max);
    });
    const result = runCleanup({ timeBudgetMs: 2500, rules: [rule, { ...rule, name: 'second' }] }, box.adapter, {
      now: () => t,
    });
    expect(box.search).toHaveBeenCalledTimes(3);
    expect(result.total).toBe(300);
    expect(result.truncated).toBe(true);
    expect(result.rules).toHaveLength(1);
  });

  it('does not count the same thread twice across rules in dry-run', () => {
    const box = fakeMailbox(() => makeThreads(10));
    const result = runCleanup({ rules: [rule, { ...rule, name: 'dup' }] }, box.adapter);
    expect(result.total).toBe(10);
    expect(result.rules[1]?.matched).toBe(0);
  });

  it('records search errors and continues with next rule', () => {
    const box = fakeMailbox(() => makeThreads(3));
    box.search.mockImplementationOnce(() => {
      throw new Error('quota');
    });
    const result = runCleanup({ dryRun: false, rules: [rule, { ...rule, name: 'next', label: 'Other' }] }, box.adapter);
    expect(result.rules[0]?.error).toBe('quota');
    expect(result.rules[1]?.matched).toBe(3);
  });
});

describe('cleanupMail (GmailApp stubbed)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubGas(threads: FakeThread[]) {
    const gmail = {
      search: vi.fn((_q: string, start: number, max: number) => threads.slice(start, start + max)),
      moveThreadsToTrash: vi.fn(),
    };
    const log = vi.fn();
    vi.stubGlobal('GmailApp', gmail);
    vi.stubGlobal('Logger', { log });
    return { gmail, log };
  }

  it('shipped config runs without throwing and follows its dryRun setting', () => {
    const { gmail } = stubGas(makeThreads(3));
    cleanupMail();
    expect(gmail.search).toHaveBeenCalled();
    expect(gmail.moveThreadsToTrash).toHaveBeenCalledTimes(CLEANUP_CONFIG.dryRun === false ? 1 : 0);
  });

  it('shipped rules in dry-run never call moveThreadsToTrash', () => {
    const { gmail, log } = stubGas(makeThreads(3));
    runCleanupWithConfig({ ...CLEANUP_CONFIG, dryRun: true });
    expect(gmail.search).toHaveBeenCalled();
    expect(gmail.moveThreadsToTrash).not.toHaveBeenCalled();
    expect(log.mock.calls.some((c) => String(c[0]).includes('[DRY-RUN]'))).toBe(true);
  });

  it('calls moveThreadsToTrash only when dryRun is false', () => {
    const { gmail } = stubGas(makeThreads(3));
    runCleanupWithConfig({ dryRun: false, rules: [rule] });
    expect(gmail.moveThreadsToTrash).toHaveBeenCalledTimes(1);
    expect(gmail.moveThreadsToTrash.mock.calls[0]?.[0]).toHaveLength(3);
  });
});
