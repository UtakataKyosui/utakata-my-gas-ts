/** 不要メール削除の設定型。GAS サービスに依存しない。 */

/** Gmail のカテゴリ（受信トレイのタブ）。`category:<name>` に変換される。 */
export type GmailCategory = 'primary' | 'social' | 'promotions' | 'updates' | 'forums' | 'reservations' | 'purchases';

/**
 * 削除ルール。指定したフィールドはすべて AND で結合される。
 * - 期間条件（`olderThanDays`、または `query` 内の `older_than:` / `before:` / `older:`）が必須。
 * - `query` に `OR` や `{ }` を使う場合は、期間条件を `olderThanDays` で指定すること
 *   （OR の片側だけに期間条件が掛かる事故を防ぐため）。
 */
export interface CleanupRule {
  /** ログ用の名前（必須・一意推奨）。 */
  name: string;
  /** false にするとこのルールをスキップする。既定 true。 */
  enabled?: boolean;
  /** Gmail ラベル名（例: 'Newsletter'）。`label:"..."` に変換。 */
  label?: string;
  /** 差出人（例: 'noreply@example.com'）。`from:(...)` に変換。 */
  from?: string;
  /** Gmail カテゴリ。`category:<name>` に変換。 */
  category?: GmailCategory;
  /** N 日より古いもの。`older_than:<N>d` に変換。1 以上の整数。 */
  olderThanDays?: number;
  /** true なら既読のみ（`-is:unread`）。 */
  readOnly?: boolean;
  /** 追加の Gmail 検索クエリ（自由記述）。括弧で囲んで結合される。 */
  query?: string;
  /** このルールで処理するスレッド数の上限（全体設定の maxThreadsPerRule より優先）。 */
  maxThreads?: number;
}

export interface CleanupConfig {
  /**
   * true（既定）なら対象をログに出すだけで移動しない。
   * 明示的に false を指定したときだけ実際にゴミ箱へ移動する。
   */
  dryRun?: boolean;
  /**
   * すべてのクエリの末尾に必ず付与する保護条件。
   * 既定: ['-is:starred', '-is:important', '-in:chats']。空配列にすると保護なし（非推奨）。
   */
  protectQuery?: readonly string[];
  /**
   * 検索結果に対してもスター付き・重要スレッドを除外する二重チェック。既定 true。
   */
  skipStarredOrImportant?: boolean;
  /** 1 ルールあたりの処理上限（既定 500）。 */
  maxThreadsPerRule?: number;
  /** 1 回の実行全体での処理上限（既定 2000）。 */
  maxThreadsTotal?: number;
  /** 経過時間の予算（ミリ秒）。GAS の 6 分制限より短く（既定 4.5 分）。 */
  timeBudgetMs?: number;
  /** dry-run 時に 1 ルールあたりログに出す件名の数（既定 5）。 */
  logSubjectSamples?: number;
  rules: readonly CleanupRule[];
}

/** 既定値を埋めた設定。 */
export interface ResolvedCleanupConfig {
  dryRun: boolean;
  protectQuery: readonly string[];
  skipStarredOrImportant: boolean;
  maxThreadsPerRule: number;
  maxThreadsTotal: number;
  timeBudgetMs: number;
  logSubjectSamples: number;
  rules: readonly CleanupRule[];
}
