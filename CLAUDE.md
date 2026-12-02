# CLAUDE.md

Google Apps Script を TypeScript + clasp 3 + rolldown で管理するリポジトリ。詳細は README.md。

## コマンド

- `pnpm check` — typecheck + lint + test + build + smoke。変更後は必ず通す（CI と同じ）
- `pnpm test` / `pnpm format`（Biome 自動修正）/ `pnpm build` / `pnpm smoke`
- `pnpm push` / `pnpm release` は clasp 認証が必要。エージェントは実行しない

## 規約

- 機能は `src/features/<name>/` に置く。ユーザーが編集する設定は各 feature の `config.ts`、トリガーは `src/triggers.config.ts`
- **トップレベル（モジュール評価時）で GAS サービス（GmailApp, CalendarApp, ScriptApp, Logger 等）を呼ばない**。関数内でのみ使う（smoke が空の vm で評価して検出する）
- ロジックは GAS 非依存の純粋関数に分け、GAS 呼び出しは薄いアダプタに閉じ込める
- テストは `test/` 配下に `src/` と同じ構成で置く（vitest、GAS グローバルは `vi.stubGlobal` でモック）
- 既存の安全策（cleanup の dryRun 既定 true、保護クエリ、件数・時間上限）を弱めない

## 公開ハンドラの追加手順

1. `src/main.ts` に名前付き export を追加（ここに export した名前だけが `dist/Code.js` のトップレベル関数になる）
2. `scripts/gas-handlers.mjs` の `GAS_HANDLERS` に追加（test と smoke が一致を検証）
3. 定期実行するなら `src/triggers.config.ts` の `MANAGED_HANDLERS` / `TRIGGER_SCHEDULES` に追加
4. 新しい Google サービスを使うなら `appsscript.json` の `oauthScopes` にスコープを追加
