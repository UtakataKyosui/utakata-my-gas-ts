/**
 * 新着メールへの自動ラベル付与プロジェクトのトリガー設定（純粋なデータ。ここで GAS サービスを呼ばないこと）。
 *
 * 変更したら `GAS_PROJECT=autoLabel pnpm push` してから、GAS エディタで `setupTriggers` を再実行する。
 */
import type { TriggerSchedule } from '../../triggers.config';

/**
 * setupTriggers が削除・再作成の対象にするハンドラ名。
 * スケジュールから外したハンドラのトリガーも、ここに残しておけば setupTriggers で削除される。
 */
export const MANAGED_HANDLERS: readonly string[] = ['autoLabelNewMail'];

export const TRIGGER_SCHEDULES: readonly TriggerSchedule[] = [
  // 新着メールへのラベル付与: 10 分ごとにポーリング（GAS にはメール受信時トリガーが無い）
  { handler: 'autoLabelNewMail', type: 'everyMinutes', minutes: 10 },
];
