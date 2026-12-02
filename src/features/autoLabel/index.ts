import { AUTO_LABEL_CONFIG } from './config';
import { normalizeLabelName } from './rules';
import { type GmailPort, runAutoLabel } from './runner';

type Thread = GoogleAppsScript.Gmail.GmailThread;
type Label = GoogleAppsScript.Gmail.GmailLabel;

/** GmailApp を GmailPort に適合させる薄いアダプタ。呼び出し時に生成する（トップレベルで GAS を触らない）。 */
export function createGmailAppPort(): GmailPort<Thread> {
  // 小文字化した名前 → ラベル。getUserLabels() は 1 回だけ呼ぶ。
  let cache: Map<string, Label> | null = null;
  const labels = (): Map<string, Label> => {
    if (cache === null) {
      cache = new Map(GmailApp.getUserLabels().map((l) => [normalizeLabelName(l.getName()).toLowerCase(), l]));
    }
    return cache;
  };

  return {
    getUserLabelNames: () => [...labels().values()].map((l) => l.getName()),
    createLabel: (name) => {
      labels().set(name.toLowerCase(), GmailApp.createLabel(name));
    },
    search: (query, max) => GmailApp.search(query, 0, max),
    addLabelToThreads: (name, threads) => {
      const label = labels().get(normalizeLabelName(name).toLowerCase());
      if (label === undefined) throw new Error(`autoLabel: label "${name}" not found`);
      label.addToThreads(threads);
    },
    now: () => Date.now(),
    log: (message) => Logger.log(message),
  };
}

/** 新着メールへのラベル自動付与（時間主導トリガーから呼ばれる）。設定は ./config.ts。 */
export function autoLabelNewMail(): void {
  runAutoLabel(AUTO_LABEL_CONFIG, createGmailAppPort());
}
