# utakata-my-gas-ts

Google Apps Script（GAS）を TypeScript + [clasp](https://github.com/google/clasp) 3 + [rolldown](https://rolldown.rs/) で管理するプロジェクト。
Gmail と Google カレンダーの定型作業を時間主導トリガーで自動化する。

機能ごとに別の Apps Script プロジェクトへデプロイする。ビルド・テスト・CI はこのリポジトリで共通。

| プロジェクト      | 公開ハンドラ            | 内容                                 | 既定のトリガー | 権限                     |
| ----------------- | ----------------------- | ------------------------------------ | -------------- | ------------------------ |
| `autoLabel`       | `autoLabelNewMail`      | 新着メールにルールでラベルを付ける   | 10 分ごと      | Gmail、トリガー管理      |
| `recurringEvents` | `insertRecurringEvents` | 定期予定をカレンダーに冪等に挿入する | 毎日 4 時台    | カレンダー、トリガー管理 |
| `cleanup`         | `cleanupMail`           | 不要メールをゴミ箱へ移動する         | 毎日 3 時台    | Gmail、トリガー管理      |

どのプロジェクトにも次の 2 つの公開ハンドラがある。

| 公開ハンドラ     | 内容                                       | 実行方法        |
| ---------------- | ------------------------------------------ | --------------- |
| `setupTriggers`  | そのプロジェクトのトリガーを（再）登録する | 手動で 1 回実行 |
| `removeTriggers` | そのプロジェクトのトリガーを全て削除する   | 手動（停止用）  |

> **GAS には「メールを受信したとき」のトリガーが無い。**
> そのため新着メールの処理は時間主導トリガーによるポーリング（定期実行）で行う。
> 受信からラベルが付くまで最大でトリガー間隔（10 分）＋ GAS の起動遅延がかかる。

## 目次

- [前提](#前提)
- [初回セットアップ](#初回セットアップ)
- [日々の運用](#日々の運用)
- [機能と設定](#機能と設定)
  - [トリガー（setupTriggers / removeTriggers）](#トリガーsetuptriggers--removetriggers)
  - [新着メールの自動ラベル（autoLabelNewMail）](#新着メールの自動ラベルautolabelnewmail)
  - [定期予定のカレンダー挿入（insertRecurringEvents）](#定期予定のカレンダー挿入insertrecurringevents)
  - [不要メールのゴミ箱移動（cleanupMail）](#不要メールのゴミ箱移動cleanupmail)
- [安全策のまとめ](#安全策のまとめ)
- [ログの確認](#ログの確認)
- [npm scripts](#npm-scripts)
- [ビルドの仕組み](#ビルドの仕組み)
- [GAS プロジェクトを追加する](#gas-プロジェクトを追加する)
- [ディレクトリ構成](#ディレクトリ構成)
- [移行の記録](#移行の記録)
- [CI](#ci)

## 前提

- Node.js 24 以上（CI は Node 26）
- pnpm（バージョンは `package.json` の `packageManager` に固定。https://pnpm.io/installation の方法で入れる）
- Gmail / Google カレンダーを使う Google アカウント

clasp はプロジェクトの devDependency なので、グローバルインストールは不要（`pnpm exec clasp ...` で使う）。

## 初回セットアップ

1. 依存関係をインストールする。

   ```sh
   pnpm install
   ```

2. <https://script.google.com/home/usersettings> を開き、「Google Apps Script API」を **オン** にする（clasp が API を使うため必須）。

3. clasp でログインする（ブラウザで認可。`~/.clasprc.json` に資格情報が保存される。コミットしないこと）。

   ```sh
   pnpm exec clasp login
   ```

4. プロジェクトごとに Apps Script プロジェクトを用意し、リポジトリ直下に `.clasp-<name>.json` を作る（git 管理外）。
   clasp 3 は `rootDir` がプロジェクトファイルのあるディレクトリの外を指すと拒否するため、プロジェクトファイルは直下に置く。
   - **新規作成する場合**（`create-script` は既存のプロジェクトファイルがあると失敗するため、空のディレクトリで作って移動する）

     ```sh
     name=autoLabel   # autoLabel / recurringEvents / cleanup
     repo=$PWD
     tmp=$(mktemp -d) && (cd "$tmp" && "$repo/node_modules/.bin/clasp" create-script --type standalone --title "utakata-gas-$name" --rootDir "dist/$name")
     mv "$tmp/.clasp.json" ".clasp-$name.json"
     ```

   - **既存のプロジェクトを使う場合**: 次の内容で `.clasp-<name>.json` を作る。`scriptId` は GAS エディタの「プロジェクトの設定」→「スクリプト ID」。

     ```json
     { "scriptId": "YOUR_SCRIPT_ID", "rootDir": "dist/autoLabel" }
     ```

5. 各機能の設定を自分用に編集する（[機能と設定](#機能と設定)）。サンプルの状態は [安全策のまとめ](#安全策のまとめ) を参照。

6. 検証してアップロードする。

   ```sh
   pnpm check   # typecheck + lint + test + build + smoke
   pnpm push    # build → smoke → 全プロジェクトに clasp push --force
   ```

7. **各プロジェクトで** GAS エディタを開き、関数 `setupTriggers` を選んで **1 回実行** する。

   ```sh
   GAS_PROJECT=autoLabel pnpm open   # recurringEvents / cleanup も同様
   ```

   初回は認可ダイアログが出るので許可する（個人用スクリプトのため「このアプリは Google で確認されていません」と出たら
   「詳細」→「（安全ではないページ）に移動」で続行する）。要求されるスコープは `src/projects/<name>/appsscript.json` の `oauthScopes`。

8. 各プロジェクトの GAS エディタの「トリガー」画面で、トリガーが 1 つずつ登録されたことを確認する。

## 日々の運用

- 設定やコードを変えたら `pnpm push`。トリガーは関数名で呼ばれるので、**push だけで新しいコードが使われる**（再登録は不要）。
- 一部のプロジェクトだけ push するときは `GAS_PROJECT` で絞る（カンマ区切りで複数可）。

  ```sh
  GAS_PROJECT=cleanup pnpm push
  GAS_PROJECT=autoLabel,cleanup pnpm push
  ```

- トリガーのスケジュール（`src/projects/<name>/triggers.ts`）を変えたときだけ、push 後にそのプロジェクトで `setupTriggers` を再実行する。
- 自動処理を止めたいときは、そのプロジェクトの GAS エディタで `removeTriggers` を実行する。
- 区切りの良いところで `pnpm release`（push → `clasp create-version`）で版を残せる。

## 機能と設定

設定はすべて TypeScript ファイルで、型チェックされる。編集後は `pnpm check` → `pnpm push`。

### トリガー（setupTriggers / removeTriggers）

設定: `src/projects/<name>/triggers.ts`（例: `cleanup`）

```ts
export const MANAGED_HANDLERS = ['cleanupMail', 'autoLabelNewMail', 'insertRecurringEvents'];

export const TRIGGER_SCHEDULES = [{ handler: 'cleanupMail', type: 'everyDays', days: 1, atHour: 3 }];
```

- `type` は `everyMinutes`（`minutes`: 1 / 5 / 10 / 15 / 30）、`everyHours`（`hours`: 1 / 2 / 4 / 6 / 8 / 12）、
  `everyDays`（`days` ≥ 1、`atHour` 0〜23）。GAS が受け付けない値は型と実行時の両方で弾く。
- `atHour(4)` は「4:00 ちょうど」ではなく **4 時台のどこか** で実行される（GAS の仕様）。タイムゾーンは `appsscript.json` の `timeZone`（Asia/Tokyo）。
- `setupTriggers` は冪等。`MANAGED_HANDLERS` に含まれるハンドラのトリガーを全て削除してから、`TRIGGER_SCHEDULES` に従って作り直す。
  何度実行してもハンドラごとに 1 つになり、スケジュールから外したハンドラのトリガーは消える。
  それ以外の関数のトリガー（エディタで手動作成したもの等）には触れない。
- `cleanup` の `MANAGED_HANDLERS` には、3 機能を 1 プロジェクトにまとめていた頃のハンドラも入っている。
  `setupTriggers` を実行すると、そのプロジェクトに残った古いトリガーも削除される。
- 設定が不正なときは既存トリガーを一切変更せずにエラーで止まる。
- `removeTriggers` はそのプロジェクトに自分が登録したトリガーを **管理対象外も含めて全て** 削除する。

### 新着メールの自動ラベル（autoLabelNewMail）

設定: `src/features/autoLabel/config.ts`（初期状態はルール 0 件）

```ts
export const AUTO_LABEL_CONFIG: AutoLabelConfig = {
  rules: [
    { label: '通知/GitHub', from: 'notifications@github.com' },
    { label: '経理/請求書', subject: ['請求書', '領収書', 'invoice', 'receipt'] },
    { label: '添付/PDF', query: 'has:attachment filename:pdf' },
  ],
  lookback: '1d',
  maxThreadsPerRule: 100,
  maxThreadsPerRun: 300,
  timeBudgetMs: 4.5 * 60 * 1000,
};
```

- ルールの条件 `from` / `to` / `subject` / `query` は AND、配列で指定した値は OR。条件が 1 つも無いルールは無視される。
- `label` は `親/子` でネスト可。存在しないラベルは親から順に自動作成される。ラベルはスレッド単位で付く（Gmail の仕様）。
- 各ルールは `(条件) -label:<対象ラベル> newer_than:<lookback>` で検索するので、既にラベルが付いたスレッドは対象外（冪等）。
- `lookback` はトリガー間隔より十分長くする。`null` にすると期間制限なし（過去メールへ一括適用したいときに一時的に使う）。
- `maxThreadsPerRule` / `maxThreadsPerRun` / `timeBudgetMs` を超えた分は次回の実行に回る。
- 注意: 条件は受信・送信を区別しない（`to:` を使うと送信済みメールも対象になりうる）。受信だけにしたい場合は `query: 'in:inbox'` などを足す。

### 定期予定のカレンダー挿入（insertRecurringEvents）

設定: `src/features/recurringEvents/config.ts`（サンプルは全て `enabled: false`）

```ts
export const RECURRING_EVENTS_CONFIG: RecurringEventsConfig = {
  // calendarId: 'xxxxxxxx@group.calendar.google.com', // 省略時はデフォルトカレンダー
  daysAhead: 28,
  rules: [
    {
      id: 'weekly-meeting',
      title: '週次定例',
      recurrence: { type: 'weekly', weekdays: [1] }, // 毎週月曜
      time: { start: '10:00', end: '10:30' },
      location: 'オンライン',
    },
    {
      id: 'month-end-closing',
      title: '月末締め',
      recurrence: { type: 'monthly', day: 'last' },
      time: { allDay: true },
      color: 'RED',
    },
  ],
};
```

- 実行ごとに今日から `daysAhead` 日分の予定を展開し、未作成のものだけを作る。作成した予定には
  タグ `<id>@<YYYY-MM-DD>` が付き、次回以降はタグで照合してスキップする（冪等）。
- `recurrence`（曜日は 0=日, 1=月, …, 6=土）
  - `{ type: 'daily' }` 毎日
  - `{ type: 'weekdays' }` 平日（月〜金。祝日は考慮しない）
  - `{ type: 'weekly', weekdays: [1, 3] }` 毎週の指定曜日
  - `{ type: 'monthly', day: 15 }` 毎月 15 日（1〜31。存在しない日の月はスキップ）、`day: 'last'` で月末
  - `{ type: 'monthlyNthWeekday', nth: 2, weekday: 2 }` 第 2 火曜（`nth` は 1〜5、`-1` で最終）
- `time`: `{ allDay: true }` または `{ start: 'HH:mm', end: 'HH:mm' }`（`end <= start` なら翌日終了）。
- 任意項目: `description` / `location` / `color`（`PALE_BLUE` … `RED`）/ `from` / `until`（`YYYY-MM-DD`、両端含む）/
  `excludeDates`（`YYYY-MM-DD` の配列）/ `enabled`（既定 true）。
- **`id` は運用開始後に変えない**（変えると同じ予定が二重に作られる）。ルールを変更・削除しても作成済みの予定は変わらないので、必要なら手動で消す。

### 不要メールのゴミ箱移動（cleanupMail）

設定: `src/features/cleanup/config.ts`

```ts
export const CLEANUP_CONFIG: CleanupConfig = {
  dryRun: false, // true にするとログに出すだけ
  rules: [
    { name: 'Newsletter ラベルで 30 日超', label: 'Newsletter', olderThanDays: 30 },
    { name: 'noreply@example.com で 7 日超', from: 'noreply@example.com', olderThanDays: 7 },
    { name: 'プロモーションの既読で 14 日超', category: 'promotions', readOnly: true, olderThanDays: 14 },
    { name: '生クエリの例', enabled: false, query: 'subject:"[CI]" from:notifications@github.com older_than:3d' },
  ],
};
```

- `dryRun` を省略するか `true` にすると、対象スレッドの件数と件名のサンプルをログに出すだけで何も移動しない。
  `dryRun: false` を明示したときだけ、実際にゴミ箱へ移動する（100 件ずつ）。ルールを変えたら、まず dry-run で対象を確認する。
- ゴミ箱への移動のみで完全削除はしない（Gmail が 30 日後に自動削除する）。
- ルールのフィールド（`label` / `from` / `category` / `olderThanDays` / `readOnly` / `query`）は AND で結合される。
- すべてのクエリに保護条件 `-is:starred -is:important -in:chats`（`protectQuery`）が自動で付き、検索結果でもスター付き・重要を二重に除外する。
- 次のルールは拒否されスキップされる: 期間条件（`olderThanDays`、または `query` 内の `older_than:` / `before:` / `older:`）が無い、
  期間条件しか無い（受信箱全体が対象になる）、`query` に `OR` や `{ }` を使っているのに `olderThanDays` が無い。
- 任意の全体設定: `maxThreadsPerRule`（既定 500）/ `maxThreadsTotal`（既定 2000）/ `timeBudgetMs`（既定 4.5 分）/ `logSubjectSamples`（既定 5）。

## 安全策のまとめ

| 機能                    | サンプルの状態                 | 有効化前にやること                                         |
| ----------------------- | ------------------------------ | ---------------------------------------------------------- |
| `autoLabelNewMail`      | ルール 0 件（何もしない）      | `config.ts` の `rules` にルールを追加する                  |
| `insertRecurringEvents` | サンプルは全て `enabled:false` | ルールを書き、使うものだけ `enabled` を外す／`true` にする |
| `cleanupMail`           | `dryRun` 省略時は dry-run      | dry-run ログで対象を確認してから `dryRun: false` にする    |

どの機能も 1 回の実行で処理する件数と時間に上限があり（GAS の 6 分制限対策）、残りは次回に回る。
GAS エディタで関数を選んで手動実行すれば、トリガーを待たずに動作を確認できる。

## ログの確認

- **GAS エディタの「実行数」画面**（`GAS_PROJECT=<name> pnpm open` → 左メニューの「実行数」）: トリガー実行・手動実行ごとの `Logger.log` 出力とエラーを確認できる。追加設定不要。
- **`GAS_PROJECT=<name> pnpm logs`（`clasp tail-logs`）**: Cloud Logging のログをターミナルに出す。使うには Apps Script プロジェクトを
  標準の Google Cloud プロジェクトに紐づけ、`.clasp-<name>.json` に `projectId` を設定する必要がある
  （`pnpm exec clasp -P .clasp-<name>.json setup-logs` で対話的に設定）。
- トリガー実行が失敗すると Google から通知メールが届く（GAS エディタの「トリガー」画面で通知頻度を変更可）。

## npm scripts

clasp を使うコマンドは、環境変数 `GAS_PROJECT`（カンマ区切り）で対象プロジェクトを絞れる。未指定なら全プロジェクト。

| コマンド                    | 内容                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm build`                | 各プロジェクトの `src/projects/<name>/main.ts` → `dist/<name>/Code.js`（IIFE）と `appsscript.json` |
| `pnpm typecheck`            | `tsc`（`tsconfig.json`: GAS 用 / `tsconfig.node.json`: テスト・スクリプト用）                      |
| `pnpm test` / `test:watch`  | vitest                                                                                             |
| `pnpm smoke`                | 各 `dist/<name>/Code.js` を node:vm で評価し、公開ハンドラがトップレベル関数か検証（要 build）     |
| `pnpm lint` / `pnpm format` | Biome（`format` は自動修正）                                                                       |
| `pnpm check`                | typecheck → lint → test → build → smoke（CI と同じ）                                               |
| `pnpm push`                 | build → smoke → 各プロジェクトに `clasp push --force`                                              |
| `pnpm release`              | push → `clasp create-version`（`pnpm deploy` は pnpm 組み込みと衝突するためこの名前）              |
| `pnpm open`                 | GAS エディタを開く（`clasp open-script`）                                                          |
| `pnpm logs`                 | `clasp tail-logs`（[ログの確認](#ログの確認) の設定が必要）                                        |

## ビルドの仕組み

GAS は ES Modules に対応しておらず、トリガーやエディタから呼べるのはトップレベルの `function name() {}` だけである。
一方、TypeScript を普通にバンドルすると関数はモジュールスコープやクロージャの中に入ってしまい、GAS から見えない。

そこで rolldown で `format: 'iife'`、`name: '_GAS'` として出力し（`var _GAS = (function () { ...; return exports; })()`）、
自作プラグイン（`rolldown.config.ts` の `gasEntryFunctions`）がエントリの export 名から

```js
function cleanupMail() {
  return _GAS.cleanupMail.apply(this, arguments);
}
```

のような委譲関数をファイル末尾に生成する。これにより、

- 内部実装は通常の ES Modules / TypeScript として分割・テストできる
- 公開されるのは各プロジェクトの `main.ts` で export した名前だけになる（内部関数が GAS エディタの関数一覧に並ばない）
- 各プロジェクトのバンドルには、そのエントリから import したコードだけが入る
- 依存ライブラリもバンドルされ、GAS 側でライブラリ設定をする必要がない

`rolldown.config.ts` は `scripts/gas-projects.mjs` の一覧からプロジェクトごとの設定を作る。
`src/projects/<name>/appsscript.json` もビルド時に検証して `dist/<name>/` にコピーされ、
`clasp push` は `dist/<name>/`（`rootDir`）だけをアップロードする。
`pnpm smoke` は出力を GAS と同じクラシックスクリプトとして評価し、公開ハンドラの存在と、
トップレベルで GAS サービスを呼んでいないこと（呼んでいれば ReferenceError）を確かめる。

## GAS プロジェクトを追加する

1. `src/features/<feature>/` に機能を作る。GAS サービス（`GmailApp` 等）は **関数の中でだけ** 呼び、ロジックはサービスに依存しない純粋関数に分けてテストしやすくする。
2. `src/projects/<name>/` に次の 3 ファイルを作る（既存プロジェクトをコピーするとよい）。
   - `main.ts`: 機能のハンドラと `setupTriggers` / `removeTriggers` を名前付き export する
   - `triggers.ts`: `MANAGED_HANDLERS` と `TRIGGER_SCHEDULES`
   - `appsscript.json`: 使う Google サービスに必要な `oauthScopes`
3. `scripts/gas-projects.mjs` の `GAS_PROJECTS` に `{ name, handlers }` を追加する（`pnpm smoke` が export との一致を検証する）。
4. `test/projects.test.ts` のエントリ表とスコープ表に追加し、機能のテストを `test/features/<feature>/` に書く。
5. [初回セットアップ](#初回セットアップ) の 4 と 7 を新しいプロジェクトについて行う。

既存プロジェクトに公開ハンドラを足すときは、手順 2 の `main.ts` / `triggers.ts` と手順 3 の `handlers` を更新する。

## ディレクトリ構成

```
rolldown.config.ts       バンドル設定と GAS 用プラグイン
.clasp-<name>.json       プロジェクトごとの clasp 設定（git 管理外）
src/
  projects/
    <name>/
      main.ts            公開ハンドラを export するエントリ
      triggers.ts        トリガーのスケジュール（ユーザー設定）
      appsscript.json    GAS マニフェスト（タイムゾーン・ランタイム・oauthScopes）
  triggers.ts            トリガーの検証・登録・削除（全プロジェクト共通）
  triggers.config.ts     トリガー設定の型
  features/
    autoLabel/           autoLabelNewMail（config.ts がユーザー設定）
    recurringEvents/     insertRecurringEvents（config.ts がユーザー設定）
    cleanup/             cleanupMail（config.ts がユーザー設定）
scripts/
  gas-projects.mjs       GAS プロジェクトと公開ハンドラの一覧（build / smoke / test / clasp-each が参照）
  smoke.mjs              ビルド成果物のスモークテスト
  clasp-each.mjs         選択したプロジェクトごとに clasp を実行する
test/                    vitest のテスト
.github/workflows/ci.yml GitHub Actions（pnpm check）
dist/<name>/             ビルド成果物（clasp の rootDir、git 管理外）
```

## 移行の記録

- 旧 GAS プロジェクト「Auto Delete Mails」のルールは `src/features/cleanup/config.ts` に移植済み。旧プロジェクトと「All Mail from Address」は削除済み。
  `cleanupMail` は旧 `deleteOldEmailsExcludingLabels` と違い、スター付き・重要・チャットのスレッドを対象にせず、1 回の実行の処理量に上限がある。
- 3 機能をまとめていた Apps Script プロジェクト（`.clasp-cleanup.json` の scriptId）は `cleanup` 用に流用している。
  分割後に `cleanup` プロジェクトで `setupTriggers` を 1 回実行すると、残っていた `autoLabelNewMail` / `insertRecurringEvents` のトリガーが削除される。
- 不要になった Apps Script プロジェクトは <https://script.google.com/home> の「︙」→「削除」、
  または `pnpm exec clasp delete-script <scriptId>` で削除できる（Google ドライブのゴミ箱に移る）。先にそのプロジェクトのトリガーを削除しておく。

## CI

`.github/workflows/ci.yml` が push / pull request ごとに `pnpm install --frozen-lockfile && pnpm check` を実行する。
CI は GAS へのアップロード（`clasp push`）は行わない。
