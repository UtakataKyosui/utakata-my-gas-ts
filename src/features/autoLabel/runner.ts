import { ADD_TO_THREADS_MAX, chunk, labelsToCreate, planRules, type SkippedRule, searchLimit } from './rules';
import type { AutoLabelConfig } from './types';

/** Gmail 操作の抽象。本番は index.ts の GmailApp アダプタ、テストではフェイクを渡す。 */
export interface GmailPort<TThread> {
  /** 既存のユーザーラベル名一覧。 */
  getUserLabelNames(): string[];
  /** ラベルを 1 つ作成する（親は事前に作成済みである前提）。 */
  createLabel(name: string): void;
  /** Gmail 検索（先頭から max 件）。 */
  search(query: string, max: number): TThread[];
  /** スレッド群にラベルを付与する（1 回あたり ADD_TO_THREADS_MAX 件以下で呼ばれる）。 */
  addLabelToThreads(label: string, threads: TThread[]): void;
  /** 現在時刻（ミリ秒）。 */
  now(): number;
  log(message: string): void;
}

export interface AutoLabelSummary {
  /** ラベル名 → 付与したスレッド数。 */
  labeled: Record<string, number>;
  /** 新規作成したラベル名（親→子の順）。 */
  created: string[];
  skipped: SkippedRule[];
  /** 時間予算または件数上限で途中終了したか（残りは次回の実行で処理される）。 */
  stoppedEarly: boolean;
}

export function runAutoLabel<TThread>(config: AutoLabelConfig, port: GmailPort<TThread>): AutoLabelSummary {
  const startedAt = port.now();
  const overBudget = (): boolean => port.now() - startedAt >= config.timeBudgetMs;

  const { plans, skipped } = planRules(config);
  for (const s of skipped) port.log(`autoLabel: skip rule #${s.index}: ${s.reason}`);

  const summary: AutoLabelSummary = { labeled: {}, created: [], skipped, stoppedEarly: false };
  if (plans.length === 0) return summary;

  const missing = labelsToCreate(
    plans.map((p) => p.label),
    port.getUserLabelNames(),
  );
  for (const name of missing) {
    port.createLabel(name);
    summary.created.push(name);
    port.log(`autoLabel: created label "${name}"`);
  }

  let remaining = config.maxThreadsPerRun;
  for (const plan of plans) {
    const limit = searchLimit(config.maxThreadsPerRule, remaining);
    if (limit === 0 || overBudget()) {
      summary.stoppedEarly = true;
      break;
    }
    const threads = port.search(plan.query, limit);
    for (const batch of chunk(threads, ADD_TO_THREADS_MAX)) {
      if (overBudget()) {
        summary.stoppedEarly = true;
        break;
      }
      port.addLabelToThreads(plan.label, batch);
      summary.labeled[plan.label] = (summary.labeled[plan.label] ?? 0) + batch.length;
      remaining -= batch.length;
    }
    if (summary.stoppedEarly) break;
  }

  const total = Object.values(summary.labeled).reduce((a, b) => a + b, 0);
  port.log(
    `autoLabel: labeled ${total} thread(s) ${JSON.stringify(summary.labeled)}${summary.stoppedEarly ? ' (stopped early; rest on next run)' : ''}`,
  );
  return summary;
}
