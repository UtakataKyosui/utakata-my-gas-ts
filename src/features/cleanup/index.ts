/**
 * 不要メールの自動削除（ゴミ箱移動）。日次トリガーで実行する想定。
 * 設定は ./config.ts、ロジックは ./logic.ts と ./runner.ts。
 */
import { CLEANUP_CONFIG } from './config';
import { type CleanupResult, type MailAdapter, runCleanup } from './runner';
import type { CleanupConfig } from './types';

/** GmailApp を使う MailAdapter。呼び出し時に生成する（トップレベルで GAS サービスを触らない）。 */
export function createGmailAdapter(): MailAdapter<GoogleAppsScript.Gmail.GmailThread> {
  return {
    search: (query, start, max) => GmailApp.search(query, start, max),
    moveToTrash: (threads) => {
      GmailApp.moveThreadsToTrash(threads);
    },
  };
}

/** 設定を差し替えて実行する（テスト・手動実行用）。 */
export function runCleanupWithConfig(config: CleanupConfig): CleanupResult {
  return runCleanup(config, createGmailAdapter(), { log: (m) => Logger.log(m) });
}

export function cleanupMail(): void {
  runCleanupWithConfig(CLEANUP_CONFIG);
}
