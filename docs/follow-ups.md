# 後続タスク

GitHub Issue 化する前の未着手タスク。Issue を作成したらこのファイルから該当項目を削除する。

## Gmail ラベル検索クエリの表記を実環境で検証し、autoLabel と cleanup で統一する

ラベルを検索クエリに埋め込む書き方が機能ごとに異なる。

- `src/features/autoLabel/rules.ts`: `label:<空白と/を-に置換>`（例 `-label:通知-GitHub`）
- `src/features/cleanup/logic.ts`: `label:"<name>"`（引用符付き）

空白・`/`・日本語を含むラベル名で、どちらの表記が実際の Gmail 検索に一致するかは未確認。autoLabel の表記が誤っている場合、誤ったラベルは付かないが、除外条件が効かず同じスレッドが毎回再処理される。

- [ ] 実際の Gmail 検索欄で `親/子`・空白入り・日本語ラベルについて両方の表記を試す
- [ ] 正しい表記に統一し、共通ヘルパーへの切り出しを検討する
- [ ] テストを実結果に合わせて更新する

## 初回デプロイと実環境での動作確認

README の「初回セットアップ」に沿って確認する。ローカルの `pnpm check` は通過済み。

- [x] Apps Script API 有効化、`pnpm exec clasp login`、`.clasp.json` 作成（新規 standalone プロジェクト `utakata-my-gas-ts`）
- [x] `pnpm push`（2026-12-03 実施。clone し直してマニフェストと公開関数 5 つを確認済み）
- [ ] `src/features/autoLabel/config.ts` にルールを追加する（現在 0 件）
- [x] 機能ごとに 3 つの Apps Script プロジェクトへ分割して push（2026-12-03。clone し直して公開関数とスコープを確認済み）
- [ ] autoLabel / recurringEvents / cleanup の各プロジェクトで `setupTriggers` を実行・認可し、トリガーが 1 つずつ登録されたことを確認する（cleanup では統合版の古いトリガーが消えることも確認）
- [x] 旧プロジェクト「Auto Delete Mails」「All Mail from Address」を廃止する（README「旧 GAS プロジェクトの廃止」）
- [x] `cleanupMail` の dry-run ログで対象を確認してから `dryRun: false` にする（2026-12-03 push 済み）
- [ ] recurringEvents の必要なルールを有効にし、予定作成と2回目の実行で重複しないことを確認する
- [ ] GitHub Actions CI の初回実行が通ること（Node 26 / pnpm 12.25.1）
