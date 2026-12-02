/**
 * 自動ラベル付けの純粋ロジック（GAS サービスに依存しない）。
 * ルールのマッチ判定は Gmail 検索に委ねるため、ここではルール→検索クエリの生成と
 * ラベル作成要否の判定などを行う。
 */
import type { AutoLabelConfig, AutoLabelRule, Matcher } from './types';

/** GmailApp.search が 1 回で返せる最大スレッド数。 */
export const GMAIL_SEARCH_MAX = 500;
/** GmailLabel.addToThreads が 1 回で受け付ける最大スレッド数。 */
export const ADD_TO_THREADS_MAX = 100;

export interface RulePlan {
  /** 正規化済みラベル名（"親/子"）。 */
  label: string;
  /** Gmail 検索クエリ。 */
  query: string;
}

export interface SkippedRule {
  index: number;
  reason: string;
}

export interface RulePlanResult {
  plans: RulePlan[];
  skipped: SkippedRule[];
}

/** 条件値を空白除去済みの配列にする（空文字は捨てる）。 */
export function normalizeMatcher(matcher: Matcher | undefined): string[] {
  if (matcher === undefined) return [];
  const values = typeof matcher === 'string' ? [matcher] : matcher;
  return values.map((v) => v.trim()).filter((v) => v.length > 0);
}

/** 検索値をクエリ用に整形する。内部の `"` は除去し、空白や括弧を含む場合は `"..."` で囲む。 */
export function quoteValue(value: string): string {
  const cleaned = value.replace(/"/g, '').trim();
  return /[\s(){}]/.test(cleaned) ? `"${cleaned}"` : cleaned;
}

/** `op:value` 句を作る。複数値は `(op:a OR op:b)`。値が無ければ空文字。 */
export function buildOperatorClause(operator: string, values: readonly string[]): string {
  const terms = values.map((v) => quoteValue(v)).filter((v) => v.length > 0 && v !== '""');
  if (terms.length === 0) return '';
  if (terms.length === 1) return `${operator}:${terms[0]}`;
  return `(${terms.map((t) => `${operator}:${t}`).join(' OR ')})`;
}

/** "親 / 子 " → "親/子"。空のセグメントは除去する。 */
export function normalizeLabelName(label: string): string {
  return label
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .join('/');
}

/** ラベル名を Gmail 検索の `label:` 用トークンに変換する（空白と `/` を `-` に置換）。 */
export function labelToSearchToken(label: string): string {
  return normalizeLabelName(label).replace(/[\s/]+/g, '-');
}

/** ルールに少なくとも 1 つ有効な条件があるか。 */
export function hasCriteria(rule: AutoLabelRule): boolean {
  return (
    normalizeMatcher(rule.from).length > 0 ||
    normalizeMatcher(rule.to).length > 0 ||
    normalizeMatcher(rule.subject).length > 0 ||
    (rule.query?.trim().length ?? 0) > 0
  );
}

/** newer_than: に渡せる値か（Gmail は d / m / y 単位）。 */
export function isValidLookback(lookback: string): boolean {
  return /^[1-9]\d*[dmy]$/.test(lookback);
}

/**
 * ルールから Gmail 検索クエリを生成する。
 * 対象ラベルが既に付いたスレッドを除外するので、同じクエリで何度実行しても冪等。
 * 条件が無いルールは null（全メールが一致してしまうため）。
 */
export function buildRuleQuery(rule: AutoLabelRule, lookback: string | null): string | null {
  if (!hasCriteria(rule)) return null;
  const label = normalizeLabelName(rule.label);
  if (label.length === 0) return null;

  const parts = [
    buildOperatorClause('from', normalizeMatcher(rule.from)),
    buildOperatorClause('to', normalizeMatcher(rule.to)),
    buildOperatorClause('subject', normalizeMatcher(rule.subject)),
  ];
  const raw = rule.query?.trim();
  if (raw) parts.push(`(${raw})`);
  parts.push(`-label:${labelToSearchToken(label)}`);
  if (lookback !== null) parts.push(`newer_than:${lookback}`);
  return parts.filter((p) => p.length > 0).join(' ');
}

/** 設定全体からルールごとの検索計画を作る。不正なルールは skipped に入れる。lookback が不正なら例外。 */
export function planRules(config: Pick<AutoLabelConfig, 'rules' | 'lookback'>): RulePlanResult {
  if (config.lookback !== null && !isValidLookback(config.lookback)) {
    throw new Error(`autoLabel: invalid lookback "${config.lookback}" (expected e.g. "1d", "2m", "1y" or null)`);
  }
  const plans: RulePlan[] = [];
  const skipped: SkippedRule[] = [];
  config.rules.forEach((rule, index) => {
    const label = normalizeLabelName(rule.label);
    if (label.length === 0) {
      skipped.push({ index, reason: 'empty label name' });
      return;
    }
    const query = buildRuleQuery(rule, config.lookback);
    if (query === null) {
      skipped.push({ index, reason: `rule for "${label}" has no criteria (from / to / subject / query)` });
      return;
    }
    plans.push({ label, query });
  });
  return { plans, skipped };
}

/** "a/b/c" → ["a", "a/b", "a/b/c"] */
export function labelAncestry(label: string): string[] {
  const segments = normalizeLabelName(label).split('/');
  return segments.filter((s) => s.length > 0).map((_, i) => segments.slice(0, i + 1).join('/'));
}

/**
 * 作成が必要なラベル名を、親→子の順で返す。
 * 既存ラベルとの比較は大文字小文字を区別しない（Gmail は大小違いの同名ラベルを作れない）。
 */
export function labelsToCreate(required: readonly string[], existing: readonly string[]): string[] {
  const known = new Set(existing.map((n) => normalizeLabelName(n).toLowerCase()));
  const result: string[] = [];
  for (const label of required) {
    for (const name of labelAncestry(label)) {
      const key = name.toLowerCase();
      if (known.has(key)) continue;
      known.add(key);
      result.push(name);
    }
  }
  return result;
}

/** 配列を size 件ずつに分割する。 */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (size < 1) throw new Error('chunk size must be >= 1');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 1 回の search で取得する件数を決める（ルール上限・残り予算・API 上限の最小値）。 */
export function searchLimit(maxThreadsPerRule: number, remainingInRun: number): number {
  return Math.max(0, Math.min(Math.floor(maxThreadsPerRule), Math.floor(remainingInRun), GMAIL_SEARCH_MAX));
}
