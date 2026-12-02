# utakata-my-gas-ts

Google Apps Script（GAS）を TypeScript + [clasp](https://github.com/google/clasp) 3 + [rolldown](https://rolldown.rs/) で管理するプロジェクト。
Gmail と Google カレンダーの定型作業を時間主導トリガーで自動化する。

| 公開ハンドラ            | 内容                                         | 既定のトリガー  |
| ----------------------- | -------------------------------------------- | --------------- |
| `autoLabelNewMail`      | 新着メールにルールでラベルを付ける           | 10 分ごと       |
| `insertRecurringEvents` | 定期予定をカレンダーに冪等に挿入する         | 毎日 4 時台     |
| `cleanupMail`           | 不要メールをゴミ箱へ移動する（既定 dry-run） | 毎日 3 時台     |
| `setupTriggers`         | 上記のトリガーを（再）登録する               | 手動で 1 回実行 |
| `removeTriggers`        | このプロジェクトのトリガーを全て削除する     | 手動（停止用）  |

> **GAS には「メールを受信したとき」のトリガーが無い。**
> そのため新着メールの処理は時間主導トリガーによるポーリング（定期実行）で行う。
> 受信からラベルが付くまで最大でトリガー間隔（10 分）＋ GAS の起動遅延がかかる。

## 目次

- [前提](#前提)
- [初回セットアップ](#初回セットアップ)
- [旧 GAS プロジェクトの廃止](#旧-gas-プロジェクトの廃止)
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
- [新しいハンドラを追加する](#新しいハンドラを追加する)
- [ディレクトリ構成](#ディレクトリ構成)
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

4. Apps Script プロジェクトを用意し、`.clasp.json` を作る（`.clasp.json` は git 管理外）。どちらか一方を行う。
   - **新規作成する場合**

     ```sh
     pnpm exec clasp create-script --type standalone --title "utakata-my-gas-ts" --rootDir dist
     ```

     リポジトリ直下に `.clasp.json`（`scriptId` と `rootDir: "dist"`）が作られる（既に `.clasp.json` がある場合は先に退避する）。
     clasp が `dist/` にマニフェストを書き出すことがあるが、`pnpm push` のたびに `dist/` はビルドで作り直され、
     リポジトリの `appsscript.json` が使われるので気にしなくてよい。

   - **既存のプロジェクトを使う場合**

     ```sh
     cp .clasp.json.example .clasp.json
     ```

     `scriptId` を書き換える（GAS エディタの「プロジェクトの設定」→「スクリプト ID」）。`rootDir` は `dist` のままにする。

5. 各機能の設定を自分用に編集する（[機能と設定](#機能と設定)）。初期状態では次のとおりで、トリガーを登録しても意図しない変更は起きない。
   - `src/features/autoLabel/config.ts`: ルールは 0 件（何もしない）。
   - `src/features/recurringEvents/config.ts`: サンプルルールはすべて `enabled: false`。
   - `src/features/cleanup/config.ts`: `dryRun: true`（ログに出すだけ）。

6. 検証してアップロードする。

   ```sh
   pnpm check   # typecheck + lint + test + build + smoke
   pnpm push    # build → smoke → clasp push --force
   ```

7. GAS エディタを開き（`pnpm open`）、関数 `setupTriggers` を選んで **1 回実行** する。
   初回は認可ダイアログが出るので許可する（個人用スクリプトのため「このアプリは Google で確認されていません」と出たら
   「詳細」→「（安全ではないページ）に移動」で続行する）。要求されるスコープは `appsscript.json` の `oauthScopes`
   （Gmail フルアクセス、カレンダー、トリガー管理）。

8. GAS エディタの「トリガー」画面で 3 つのトリガーが登録されたことを確認する。

9. このリポジトリに置き換えた旧 GAS プロジェクトを廃止する（[旧 GAS プロジェクトの廃止](#旧-gas-プロジェクトの廃止)）。

## 旧 GAS プロジェクトの廃止

このリポジトリに置き換えた旧プロジェクトは、手動で削除する（clasp にはプロジェクトを削除するコマンドが無い）。

| 旧プロジェクト        | 内容                                                         | 置き換え先                                           |
| --------------------- | ------------------------------------------------------------ | ---------------------------------------------------- |
| Auto Delete Mails     | 1 か月より古く、除外ラベルの付いていないメールをゴミ箱へ移動 | `cleanupMail`（ルールは `cleanup/config.ts` に移植） |
| All Mail from Address | 受信トレイの送信者一覧をログに出力                           | なし（廃止）                                         |

`cleanupMail` は旧 `deleteOldEmailsExcludingLabels` と次の点が異なる。

- スター付き・重要・チャットのスレッドは対象外（旧スクリプトはこれらも移動していた）。
- 1 回の実行で処理する件数と時間に上限がある。残りは次回の実行で処理する。
- 既定は dry-run。

手順:

1. GAS エディタの実行ログで `cleanupMail` の dry-run 結果（対象件数と件名）を確認する。
2. 旧プロジェクトを <https://script.google.com/home> で開き、左メニューの「トリガー」から登録済みのトリガーをすべて削除する。
3. <https://script.google.com/home> のプロジェクト一覧で、旧プロジェクトの「︙」→「削除」を選ぶ（Google ドライブのゴミ箱に移り、30 日間は復元できる）。
4. `src/features/cleanup/config.ts` を `dryRun: false` にして `pnpm push` する。旧スクリプトを止めてから
   この操作をするまでの間は、メールの自動削除が行われない。

## 日々の運用

- 設定やコードを変えたら `pnpm push`。トリガーは関数名で呼ばれるので、**push だけで新しいコードが使われる**（再登録は不要）。
- トリガーのスケジュール（`src/triggers.config.ts`）を変えたときだけ、`pnpm push` 後に `setupTriggers` を再実行する。
- 自動処理を止めたいときは GAS エディタで `removeTriggers` を実行する。
- 区切りの良いところで `pnpm release`（push → `clasp create-version`）で版を残せる。

## 機能と設定

設定はすべて TypeScript ファイルで、型チェックされる。編集後は `pnpm check` → `pnpm push`。

### トリガー（setupTriggers / removeTriggers）

設定: `src/triggers.config.ts`

```ts
export const MANAGED_HANDLERS = ['autoLabelNewMail', 'insertRecurringEvents', 'cleanupMail'];

export const TRIGGER_SCHEDULES = [
  { handler: 'autoLabelNewMail', type: 'everyMinutes', minutes: 10 },
  { handler: 'insertRecurringEvents', type: 'everyDays', days: 1, atHour: 4 },
  { handler: 'cleanupMail', type: 'everyDays', days: 1, atHour: 3 },
];
```

- `type` は `everyMinutes`（`minutes`: 1 / 5 / 10 / 15 / 30）、`everyHours`（`hours`: 1 / 2 / 4 / 6 / 8 / 12）、
  `everyDays`（`days` ≥ 1、`atHour` 0〜23）。GAS が受け付けない値は型と実行時の両方で弾く。
- `atHour(4)` は「4:00 ちょうど」ではなく **4 時台のどこか** で実行される（GAS の仕様）。タイムゾーンは `appsscript.json` の `timeZone`（Asia/Tokyo）。
- `setupTriggers` は冪等。`MANAGED_HANDLERS` に含まれるハンドラのトリガーを全て削除してから、`TRIGGER_SCHEDULES` に従って作り直す。
  何度実行してもハンドラごとに 1 つになり、スケジュールから外したハンドラのトリガーは消える。
  それ以外の関数のトリガー（エディタで手動作成したもの等）には触れない。
- 設定が不正なときは既存トリガーを一切変更せずにエラーで止まる。
- `removeTriggers` はこのプロジェクトに自分が登録したトリガーを **管理対象外も含めて全て** 削除する。

### 新着メールの自動ラベル（autoLabelNewMail）

設定: `src/features/autoLabel/config.ts`

```ts
export const AUTO_LABEL_CONFIG: AutoLabelConfig = {
  rules: [
    { label: '通知/GitHub', from: 'notifications@github.com' },
    { label: '経理/請求書', subject: ['請求書', '領収書', 'invoice', 'receipt'] },
    { label: '添付/PDF', query: 'has:attachment filename:pdf' },
    { label: 'ニュースレター', from: ['newsletter@example.com', 'news@example.org'], query: 'category:promotions' },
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
  dryRun: true, // 確認後に false にする
  rules: [
    { name: 'Newsletter ラベルで 30 日超', label: 'Newsletter', olderThanDays: 30 },
    { name: 'noreply@example.com で 7 日超', from: 'noreply@example.com', olderThanDays: 7 },
    { name: 'プロモーションの既読で 14 日超', category: 'promotions', readOnly: true, olderThanDays: 14 },
    { name: '生クエリの例', enabled: false, query: 'subject:"[CI]" from:notifications@github.com older_than:3d' },
  ],
};
```

- **既定は dry-run**。対象スレッドの件数と件名のサンプルをログに出すだけで何も移動しない。
  ログで対象を確認してから `dryRun: false` を明示したときだけ、実際にゴミ箱へ移動する（100 件ずつ）。
- ゴミ箱への移動のみで完全削除はしない（Gmail が 30 日後に自動削除する）。
- ルールのフィールド（`label` / `from` / `category` / `olderThanDays` / `readOnly` / `query`）は AND で結合される。
- すべてのクエリに保護条件 `-is:starred -is:important -in:chats`（`protectQuery`）が自動で付き、検索結果でもスター付き・重要を二重に除外する。
- 次のルールは拒否されスキップされる: 期間条件（`olderThanDays`、または `query` 内の `older_than:` / `before:` / `older:`）が無い、
  期間条件しか無い（受信箱全体が対象になる）、`query` に `OR` や `{ }` を使っているのに `olderThanDays` が無い。
- 任意の全体設定: `maxThreadsPerRule`（既定 500）/ `maxThreadsTotal`（既定 2000）/ `timeBudgetMs`（既定 4.5 分）/ `logSubjectSamples`（既定 5）。

## 安全策のまとめ

| 機能                    | 既定の状態                     | 有効化前にやること                                               |
| ----------------------- | ------------------------------ | ---------------------------------------------------------------- |
| `autoLabelNewMail`      | ルール 0 件（何もしない）      | `config.ts` の `rules` にルールを追加する                        |
| `insertRecurringEvents` | サンプルは全て `enabled:false` | ルールを書き、使うものだけ `enabled` を外す／`true` にする       |
| `cleanupMail`           | `dryRun: true`                 | 数日分の dry-run ログで対象を確認してから `dryRun: false` にする |

どの機能も 1 回の実行で処理する件数と時間に上限があり（GAS の 6 分制限対策）、残りは次回に回る。
GAS エディタで関数を選んで手動実行すれば、トリガーを待たずに動作を確認できる。

## ログの確認

- **GAS エディタの「実行数」画面**（`pnpm open` → 左メニューの「実行数」）: トリガー実行・手動実行ごとの `Logger.log` 出力とエラーを確認できる。追加設定不要。
- **`pnpm logs`（`clasp tail-logs`）**: Cloud Logging のログをターミナルに出す。使うには Apps Script プロジェクトを
  標準の Google Cloud プロジェクトに紐づけ、`.clasp.json` に `projectId` を設定する必要がある（`pnpm exec clasp setup-logs` で対話的に設定）。
  `pnpm logs --watch` で追従表示。
- トリガー実行が失敗すると Google から通知メールが届く（GAS エディタの「トリガー」画面で通知頻度を変更可）。

## npm scripts

| コマンド                    | 内容                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm build`                | `src/main.ts` → `dist/Code.js`（IIFE）と `dist/appsscript.json` を出力                |
| `pnpm typecheck`            | `tsc`（`tsconfig.json`: GAS 用 / `tsconfig.node.json`: テスト・スクリプト用）         |
| `pnpm test` / `test:watch`  | vitest                                                                                |
| `pnpm smoke`                | `dist/Code.js` を node:vm で評価し、公開ハンドラがトップレベル関数か検証（要 build）  |
| `pnpm lint` / `pnpm format` | Biome（`format` は自動修正）                                                          |
| `pnpm check`                | typecheck → lint → test → build → smoke（CI と同じ）                                  |
| `pnpm push`                 | build → smoke → `clasp push --force`                                                  |
| `pnpm release`              | push → `clasp create-version`（`pnpm deploy` は pnpm 組み込みと衝突するためこの名前） |
| `pnpm open`                 | GAS エディタを開く（`clasp open-script`）                                             |
| `pnpm logs`                 | `clasp tail-logs`（[ログの確認](#ログの確認) の設定が必要）                           |

## ビルドの仕組み

GAS は ES Modules に対応しておらず、トリガーやエディタから呼べるのはトップレベルの `function name() {}` だけである。
一方、TypeScript を普通にバンドルすると関数はモジュールスコープやクロージャの中に入ってしまい、GAS から見えない。

そこで rolldown で `format: 'iife'`、`name: '_GAS'` として出力し（`var _GAS = (function () { ...; return exports; })()`）、
自作プラグイン（`rolldown.config.ts` の `gasEntryFunctions`）がエントリの export 名から

```js
function autoLabelNewMail() {
  return _GAS.autoLabelNewMail.apply(this, arguments);
}
```

のような委譲関数をファイル末尾に生成する。これにより、

- 内部実装は通常の ES Modules / TypeScript として分割・テストできる
- 公開されるのは `src/main.ts` で export した名前だけになる（内部関数が GAS エディタの関数一覧に並ばない）
- 依存ライブラリもバンドルされ、GAS 側でライブラリ設定をする必要がない

`appsscript.json` もビルド時に検証して `dist/` にコピーされ、`clasp push` は `dist/`（`rootDir`）だけをアップロードする。
`pnpm smoke` は出力を GAS と同じクラシックスクリプトとして評価し、公開ハンドラの存在と、
トップレベルで GAS サービスを呼んでいないこと（呼んでいれば ReferenceError）を確かめる。

## 新しいハンドラを追加する

1. `src/features/<name>/` を作る。GAS サービス（`GmailApp` 等）は **関数の中でだけ** 呼び、ロジックはサービスに依存しない純粋関数に分けてテストしやすくする。
2. `src/main.ts` にハンドラを名前付き export する（`export { myHandler } from './features/<name>/index';`）。
3. `scripts/gas-handlers.mjs` の `GAS_HANDLERS` に名前を追加する（`test/main.test.ts` と `pnpm smoke` が一致を検証する）。
4. 定期実行するなら `src/triggers.config.ts` の `MANAGED_HANDLERS` と `TRIGGER_SCHEDULES` に追加する。
5. 新しい Google サービスを使うなら `appsscript.json` の `oauthScopes` にスコープを追加する（追加後の初回実行で再認可が必要）。
6. テストを `test/features/<name>/` に書き、`pnpm check` → `pnpm push`（トリガーを変えたら `setupTriggers` を再実行）。

## ディレクトリ構成

```
appsscript.json          GAS マニフェスト（タイムゾーン・ランタイム・oauthScopes。build で dist/ にコピー）
rolldown.config.ts       バンドル設定と GAS 用プラグイン
.clasp.json.example      .clasp.json のひな形（.clasp.json は git 管理外）
src/
  main.ts                公開ハンドラを export する唯一のエントリ
  triggers.ts            setupTriggers / removeTriggers
  triggers.config.ts     トリガーのスケジュール（ユーザー設定）
  features/
    autoLabel/           autoLabelNewMail（config.ts がユーザー設定）
    recurringEvents/     insertRecurringEvents（config.ts がユーザー設定）
    cleanup/             cleanupMail（config.ts がユーザー設定）
scripts/
  gas-handlers.mjs       公開ハンドラ名の一覧（smoke / test が参照）
  smoke.mjs              ビルド成果物のスモークテスト
test/                    vitest のテスト（src/ と同じ構成）
.github/workflows/ci.yml GitHub Actions（pnpm check）
dist/                    ビルド成果物（clasp の rootDir、git 管理外）
```

## CI

`.github/workflows/ci.yml` が push / pull request ごとに `pnpm install --frozen-lockfile && pnpm check` を実行する。
CI は GAS へのアップロード（`clasp push`）は行わない。
