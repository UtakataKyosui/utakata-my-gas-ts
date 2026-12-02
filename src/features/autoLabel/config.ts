import type { AutoLabelConfig } from './types';

/**
 * 自動ラベル付けの設定。ルールを編集してから `pnpm push` する。
 *
 * - 各ルールの条件（from / to / subject / query）は AND、配列は OR。
 * - 既に対象ラベルが付いているスレッドは検索で除外されるため、何度実行しても結果は同じ（冪等）。
 * - ラベルはスレッド単位で付与される（Gmail の仕様）。
 */
export const AUTO_LABEL_CONFIG: AutoLabelConfig = {
  rules: [
    // GitHub の通知
    { label: '通知/GitHub', from: 'notifications@github.com' },
    // 請求書・領収書（件名のいずれかに一致）
    { label: '経理/請求書', subject: ['請求書', '領収書', 'invoice', 'receipt'] },
    // 任意の Gmail 検索クエリ（添付付きの PDF）
    { label: '添付/PDF', query: 'has:attachment filename:pdf' },
    // 条件の組み合わせ（AND）
    { label: 'ニュースレター', from: ['newsletter@example.com', 'news@example.org'], query: 'category:promotions' },
  ],
  lookback: '1d',
  maxThreadsPerRule: 100,
  maxThreadsPerRun: 300,
  timeBudgetMs: 4.5 * 60 * 1000,
};
