/**
 * 不要メール自動削除の設定（ユーザーが編集するファイル）。
 *
 * - 一致したスレッドは「ゴミ箱へ移動」するだけ（完全削除しない。Gmail が 30 日後に自動削除）。
 * - dryRun は既定 true。ログ（`pnpm logs` / Apps Script の実行ログ）で対象を確認してから
 *   `dryRun: false` に変更すること。
 * - すべてのクエリには protectQuery（既定: -is:starred -is:important -in:chats）が自動で付く。
 * - 各ルールは期間条件（olderThanDays か query 内の older_than:/before:）と、
 *   それ以外の絞り込み条件（label / from / category / query）が必須。満たさないルールはスキップされる。
 */
import type { CleanupConfig } from './types';

export const CLEANUP_CONFIG: CleanupConfig = {
  dryRun: false,
  rules: [
    {
      // 旧 GAS プロジェクト「Auto Delete Mails」(deleteOldEmailsExcludingLabels) から移植。
      // 1 か月より古いメールのうち、以下のラベルが付いていないものを対象にする。
      name: '除外ラベル以外で 30 日超',
      olderThanDays: 30,
      query: [
        '"Sun Asterisk"',
        'Fitbit',
        '楽天カード株式会社',
        '引っ越し見積り',
        'サポーターズ[就活]',
        'PayPay',
        'Moneytree',
        'doda新卒エージェント',
        'Amazon',
        'Googleサブスク',
        '三井住友カード',
        'ルナルナ',
        'Locca',
        '北陸電力',
        'Spir',
        '三井住友銀行',
        'ゆうちょ銀行',
        'しまむら',
      ]
        .map((label) => `-label:${label}`)
        .join(' '),
    },
  ],
};
