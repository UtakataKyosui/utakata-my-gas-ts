import type { AutoLabelConfig } from './types';

/**
 * 自動ラベル付けの設定。ルールを編集してから `pnpm push` する。
 *
 * - 各ルールの条件（from / to / subject / query）は AND、配列は OR。
 * - 既に対象ラベルが付いているスレッドは検索で除外されるため、何度実行しても結果は同じ（冪等）。
 * - ラベルはスレッド単位で付与される（Gmail の仕様）。
 */
export const AUTO_LABEL_CONFIG: AutoLabelConfig = {
  // ルールを追加すると有効になる。書き方の例:
  //   { label: '通知/GitHub', from: 'notifications@github.com' },
  //   { label: '経理/請求書', subject: ['請求書', '領収書', 'invoice', 'receipt'] },
  //   { label: '添付/PDF', query: 'has:attachment filename:pdf' },
  rules: [],
  lookback: '1d',
  maxThreadsPerRule: 100,
  maxThreadsPerRun: 300,
  timeBudgetMs: 4.5 * 60 * 1000,
};
