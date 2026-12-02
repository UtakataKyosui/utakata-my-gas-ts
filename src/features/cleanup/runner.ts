/**
 * ルールを順に評価してスレッドをゴミ箱へ移動する実行ロジック。
 * Gmail へのアクセスは MailAdapter 経由（GAS 実装は index.ts）なので、テストで差し替えられる。
 */
import { buildQuery, chunk, createTimeBudget, GMAIL_BATCH_SIZE, resolveConfig, truncate, validateRule } from './logic';
import type { CleanupConfig } from './types';

/** runner が使う GmailThread の最小インターフェース。 */
export interface ThreadLike {
  getId(): string;
  getFirstMessageSubject(): string;
  hasStarredMessages(): boolean;
  isImportant(): boolean;
}

export interface MailAdapter<T extends ThreadLike = ThreadLike> {
  search(query: string, start: number, max: number): T[];
  /** 最大 GMAIL_BATCH_SIZE 件ずつ渡される。 */
  moveToTrash(threads: T[]): void;
}

export interface RuleResult {
  name: string;
  query: string;
  /** dry-run 時は「移動対象」件数、実行時は移動した件数。 */
  matched: number;
  skippedProtected: number;
  error?: string;
}

export interface CleanupResult {
  dryRun: boolean;
  rules: RuleResult[];
  total: number;
  /** 上限・時間予算で途中終了したか。 */
  truncated: boolean;
}

export interface RunOptions {
  log?: (message: string) => void;
  now?: () => number;
}

export function runCleanup<T extends ThreadLike>(
  config: CleanupConfig,
  adapter: MailAdapter<T>,
  options: RunOptions = {},
): CleanupResult {
  const log = options.log ?? (() => {});
  const cfg = resolveConfig(config);
  const budget = createTimeBudget(cfg.timeBudgetMs, options.now);
  const seen = new Set<string>();
  const result: CleanupResult = { dryRun: cfg.dryRun, rules: [], total: 0, truncated: false };
  const mode = cfg.dryRun ? '[DRY-RUN]' : '[TRASH]';

  for (const rule of cfg.rules) {
    if (rule.enabled === false) continue;
    const query = buildQuery(rule, cfg.protectQuery);
    const errors = validateRule(rule);
    if (errors.length > 0) {
      const error = errors.join('; ');
      log(`cleanupMail: rule "${rule.name}" rejected: ${error}`);
      result.rules.push({ name: rule.name, query, matched: 0, skippedProtected: 0, error });
      continue;
    }
    if (budget.isExhausted() || result.total >= cfg.maxThreadsTotal) {
      result.truncated = true;
      break;
    }

    const ruleLimit = Math.min(rule.maxThreads ?? cfg.maxThreadsPerRule, cfg.maxThreadsPerRule);
    const ruleResult: RuleResult = { name: rule.name, query, matched: 0, skippedProtected: 0 };
    result.rules.push(ruleResult);
    const samples: string[] = [];
    // dry-run では結果が減らないので素直にページング。
    // 実移動では移動済みスレッドが検索結果から消えるため、残った（保護・重複で移動しなかった）件数ぶんだけ読み飛ばす。
    let start = 0;
    let kept = 0;

    try {
      while (true) {
        const remaining = Math.min(ruleLimit - ruleResult.matched, cfg.maxThreadsTotal - result.total);
        if (remaining <= 0) {
          result.truncated = true;
          break;
        }
        if (budget.isExhausted()) {
          result.truncated = true;
          break;
        }
        const page = adapter.search(query, start, GMAIL_BATCH_SIZE);
        if (page.length === 0) break;

        const targets: T[] = [];
        let newInPage = 0;
        for (const thread of page) {
          const id = thread.getId();
          if (seen.has(id)) continue;
          seen.add(id);
          newInPage++;
          if (cfg.skipStarredOrImportant && (thread.hasStarredMessages() || thread.isImportant())) {
            ruleResult.skippedProtected++;
            continue;
          }
          if (targets.length < remaining) targets.push(thread);
        }

        for (const t of targets) {
          if (samples.length < cfg.logSubjectSamples) samples.push(truncate(t.getFirstMessageSubject()));
        }
        if (!cfg.dryRun) {
          for (const batch of chunk(targets, GMAIL_BATCH_SIZE)) adapter.moveToTrash(batch);
        }
        ruleResult.matched += targets.length;
        result.total += targets.length;

        // 新規スレッドが無い（全て処理済み・保護対象）ページが続くと進まないので終了。
        if (newInPage === 0) break;
        if (page.length < GMAIL_BATCH_SIZE) break;
        kept += page.length - targets.length;
        start = cfg.dryRun ? start + page.length : kept;
      }
    } catch (e) {
      ruleResult.error = e instanceof Error ? e.message : String(e);
      log(`cleanupMail: rule "${rule.name}" failed: ${ruleResult.error}`);
    }

    log(`cleanupMail: ${mode} rule "${rule.name}" query="${query}" threads=${ruleResult.matched}`);
    if (ruleResult.skippedProtected > 0) {
      log(`cleanupMail:   skipped ${ruleResult.skippedProtected} starred/important thread(s)`);
    }
    for (const s of samples) log(`cleanupMail:   - ${s}`);
  }

  log(
    `cleanupMail: ${mode} done. total=${result.total} elapsed=${budget.elapsed()}ms` +
      (result.truncated ? ' (stopped by limit/time budget; remaining will be handled next run)' : ''),
  );
  return result;
}
