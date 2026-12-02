/** 条件値。配列の場合はいずれかに一致すれば OK（OR）。 */
export type Matcher = string | readonly string[];

/**
 * 自動ラベル付けルール。
 * 指定した条件はすべて AND で結合され、1 つの Gmail 検索クエリになる。
 * 条件が 1 つも無いルールは「全新着メールにラベルを付ける」事故を防ぐため無視される。
 */
export interface AutoLabelRule {
  /** 付与するラベル名。"親/子" 形式でネスト可。存在しなければ親から順に自動作成する。 */
  label: string;
  /** 差出人（Gmail の from: 演算子）。 */
  from?: Matcher;
  /** 宛先（Gmail の to: 演算子）。 */
  to?: Matcher;
  /** 件名（Gmail の subject: 演算子）。 */
  subject?: Matcher;
  /** 任意の Gmail 検索クエリ。括弧で囲んで他の条件と AND 結合される。 */
  query?: string;
}

export interface AutoLabelConfig {
  rules: readonly AutoLabelRule[];
  /**
   * 検索対象とする期間（Gmail の newer_than: 演算子の値。例 "1d", "2m", "1y"）。
   * トリガー間隔より十分長くすること。null で期間制限なし（初回の過去メール一括適用など）。
   */
  lookback: string | null;
  /** 1 ルールあたり 1 回の実行で処理する最大スレッド数（GmailApp.search の上限 500 に丸める）。 */
  maxThreadsPerRule: number;
  /** 1 回の実行で処理する最大スレッド数（全ルール合計）。 */
  maxThreadsPerRun: number;
  /** 実行時間の予算（ミリ秒）。GAS の 6 分制限より短くする。超えたら残りは次回に回す。 */
  timeBudgetMs: number;
}
