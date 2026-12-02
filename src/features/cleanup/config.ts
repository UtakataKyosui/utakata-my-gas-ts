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
  dryRun: true,
  rules: [
    {
      name: 'Newsletter ラベルで 30 日超',
      label: 'Newsletter',
      olderThanDays: 30,
    },
    {
      name: 'noreply@example.com で 7 日超',
      from: 'noreply@example.com',
      olderThanDays: 7,
    },
    {
      name: 'プロモーションの既読で 14 日超',
      category: 'promotions',
      readOnly: true,
      olderThanDays: 14,
    },
    {
      name: '生クエリの例（無効化中）',
      enabled: false,
      query: 'subject:"[CI]" from:notifications@github.com older_than:3d',
    },
  ],
};
