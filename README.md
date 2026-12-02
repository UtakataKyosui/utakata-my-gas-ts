# utakata-my-gas-ts

Google Apps Script を TypeScript + [clasp](https://github.com/google/clasp) + [rolldown](https://rolldown.rs/) で管理するプロジェクト。

機能:

- 新着メールへのラベル自動付与（`autoLabelNewMail`）
- 定期予定のカレンダー自動挿入（`insertRecurringEvents`）
- 不要メールの自動削除・ゴミ箱移動（`cleanupMail`）
- トリガー登録（`setupTriggers`）

## セットアップ

```sh
pnpm install
pnpm exec clasp login            # 初回のみ。~/.clasprc.json が作られる（コミットしない）
cp .clasp.json.example .clasp.json   # scriptId を自分のプロジェクトのものに書き換える
pnpm check                       # typecheck + lint + test + build + smoke
pnpm push                        # build → smoke → clasp push
```

## スクリプト

| コマンド                    | 内容                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm build`                | `src/main.ts` → `dist/Code.js`（IIFE）と `dist/appsscript.json` を出力               |
| `pnpm typecheck`            | `tsc`（`tsconfig.json`: GAS 用 / `tsconfig.node.json`: テスト・スクリプト用）        |
| `pnpm test`                 | vitest                                                                               |
| `pnpm smoke`                | `dist/Code.js` を node:vm で評価し、公開ハンドラがトップレベル関数か検証（要 build） |
| `pnpm lint` / `pnpm format` | Biome                                                                                |
| `pnpm push`                 | build → smoke → `clasp push --force`                                                 |
| `pnpm release`              | push → `clasp create-version`                                                        |

## ディレクトリ構成

```
appsscript.json          GAS マニフェスト（build で dist/ にコピー）
rolldown.config.ts       バンドル設定と GAS 用プラグイン
src/
  main.ts                公開ハンドラを export する唯一のエントリ
  triggers.ts            setupTriggers
  features/
    autoLabel/           autoLabelNewMail
    recurringEvents/     insertRecurringEvents
    cleanup/             cleanupMail
scripts/
  gas-handlers.mjs       公開ハンドラ名の一覧（smoke / test が参照）
  smoke.mjs              ビルド成果物のスモークテスト
test/                    vitest のテスト
dist/                    ビルド成果物（clasp の rootDir、git 管理外）
```

## ビルドの仕組み

GAS は ES Modules に対応しておらず、トリガーやエディタから呼べるのはトップレベルの `function name() {}` だけである。
そこで rolldown で `format: 'iife'`、`name: '_GAS'` として出力し、自作プラグインがエントリの export 名から
`function name() { return _GAS.name.apply(this, arguments); }` をファイル末尾に生成する。
公開ハンドラを増やすときは `src/main.ts` に名前付き export を足し、`scripts/gas-handlers.mjs` も更新する。
