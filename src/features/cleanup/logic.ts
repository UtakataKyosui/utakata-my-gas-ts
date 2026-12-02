/**
 * 不要メール削除の純粋ロジック（GAS サービス非依存）。
 * ルール → Gmail 検索クエリ組み立て、バリデーション、バッチ分割、時間予算判定。
 */
import type { CleanupConfig, CleanupRule, ResolvedCleanupConfig } from './types';

/** GmailApp.moveThreadsToTrash / search の 1 回あたり上限。 */
export const GMAIL_BATCH_SIZE = 100;

export const DEFAULT_PROTECT_QUERY: readonly string[] = ['-is:starred', '-is:important', '-in:chats'];

export const DEFAULTS = {
  maxThreadsPerRule: 500,
  maxThreadsTotal: 2000,
  timeBudgetMs: 4.5 * 60 * 1000,
  logSubjectSamples: 5,
} as const;

/** 期間条件とみなす演算子。 */
const TIME_CONDITION = /(^|[\s(])-?(older_than|before|older):\S+/i;
/** 範囲を広げうる構文（OR / { } グループ）。 */
const WIDENING_SYNTAX = /(^|\s)OR(\s|$)|[{}]/;
/** 削除対象として危険な検索範囲。 */
const FORBIDDEN_SCOPE = /(^|[\s(])(in:(anywhere|trash|spam|sent|drafts)|is:(starred|important))(\s|\)|$)/i;

export function resolveConfig(config: CleanupConfig): ResolvedCleanupConfig {
  return {
    // 明示的に false のときだけ実移動。
    dryRun: config.dryRun !== false,
    protectQuery: config.protectQuery ?? DEFAULT_PROTECT_QUERY,
    skipStarredOrImportant: config.skipStarredOrImportant !== false,
    maxThreadsPerRule: positiveIntOr(config.maxThreadsPerRule, DEFAULTS.maxThreadsPerRule),
    maxThreadsTotal: positiveIntOr(config.maxThreadsTotal, DEFAULTS.maxThreadsTotal),
    timeBudgetMs: positiveIntOr(config.timeBudgetMs, DEFAULTS.timeBudgetMs),
    logSubjectSamples: nonNegativeIntOr(config.logSubjectSamples, DEFAULTS.logSubjectSamples),
    rules: config.rules,
  };
}

function positiveIntOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0 ? value : fallback;
}

function nonNegativeIntOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function quote(value: string): string {
  return `"${value.replace(/"/g, '')}"`;
}

/** ルールの条件部分（保護条件を除く）を組み立てる。 */
export function buildRuleConditions(rule: CleanupRule): string[] {
  const parts: string[] = [];
  if (rule.label !== undefined && rule.label.trim() !== '') parts.push(`label:${quote(rule.label.trim())}`);
  if (rule.from !== undefined && rule.from.trim() !== '') parts.push(`from:(${rule.from.trim()})`);
  if (rule.category !== undefined) parts.push(`category:${rule.category}`);
  if (rule.olderThanDays !== undefined) parts.push(`older_than:${rule.olderThanDays}d`);
  if (rule.readOnly === true) parts.push('-is:unread');
  if (rule.query !== undefined && rule.query.trim() !== '') parts.push(`(${rule.query.trim()})`);
  return parts;
}

/** ルール → Gmail 検索クエリ（保護条件付き）。バリデーションは行わない。 */
export function buildQuery(rule: CleanupRule, protectQuery: readonly string[] = DEFAULT_PROTECT_QUERY): string {
  const parts = buildRuleConditions(rule);
  for (const p of protectQuery) {
    const term = p.trim();
    if (term !== '' && !parts.includes(term)) parts.push(term);
  }
  return parts.join(' ');
}

/** ルールの問題点を返す（空配列なら OK）。 */
export function validateRule(rule: CleanupRule): string[] {
  const errors: string[] = [];
  if (rule.name.trim() === '') errors.push('name is empty');

  const conditions = buildRuleConditions(rule);
  if (conditions.length === 0) errors.push('rule has no conditions (empty query)');

  if (rule.olderThanDays !== undefined && !(Number.isInteger(rule.olderThanDays) && rule.olderThanDays >= 1)) {
    errors.push('olderThanDays must be an integer >= 1');
  }
  if (rule.maxThreads !== undefined && !(Number.isInteger(rule.maxThreads) && rule.maxThreads >= 1)) {
    errors.push('maxThreads must be an integer >= 1');
  }

  const rawQuery = rule.query?.trim() ?? '';
  const widening = WIDENING_SYNTAX.test(rawQuery);
  if (widening && rule.olderThanDays === undefined) {
    errors.push('query uses OR / { } ; specify the time condition with olderThanDays');
  }
  const hasTime = rule.olderThanDays !== undefined || (!widening && TIME_CONDITION.test(rawQuery));
  if (!hasTime) {
    errors.push('rule has no time condition (olderThanDays or older_than:/before:/older: in query)');
  }
  // 期間条件だけ（older_than:30d など）のルールは受信箱全体が対象になるので拒否。
  const nonTimeConditions =
    (rule.label?.trim() ? 1 : 0) +
    (rule.from?.trim() ? 1 : 0) +
    (rule.category !== undefined ? 1 : 0) +
    (rawQuery.replace(new RegExp(TIME_CONDITION.source, 'gi'), ' ').trim() !== '' ? 1 : 0);
  if (nonTimeConditions === 0) {
    errors.push('rule is too broad: add label / from / category / query besides the time condition');
  }
  if (FORBIDDEN_SCOPE.test(rawQuery)) {
    errors.push('query must not target in:anywhere/trash/spam/sent/drafts or is:starred/is:important');
  }
  return errors;
}

/** 配列を size 件ずつに分割する。 */
export function chunk<T>(items: readonly T[], size: number = GMAIL_BATCH_SIZE): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error(`invalid chunk size: ${size}`);
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export interface TimeBudget {
  /** 経過ミリ秒。 */
  elapsed(): number;
  /** 予算を使い切ったか。 */
  isExhausted(): boolean;
}

/** 開始時刻と予算から経過時間判定を作る。now は差し替え可能（テスト用）。 */
export function createTimeBudget(budgetMs: number, now: () => number = Date.now): TimeBudget {
  const start = now();
  return {
    elapsed: () => now() - start,
    isExhausted: () => now() - start >= budgetMs,
  };
}

/** ログ用に件名を短縮する。 */
export function truncate(text: string, max = 60): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
