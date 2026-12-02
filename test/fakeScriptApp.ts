import { vi } from 'vitest';

/** fake が記録するトリガー（作成時のビルダー呼び出しを含む）。 */
export interface FakeTrigger {
  readonly id: string;
  readonly handler: string;
  readonly calls: readonly string[];
  getHandlerFunction(): string;
  getUniqueId(): string;
}

/**
 * 状態を持つ ScriptApp の fake。newTrigger(...).timeBased()....create() で triggers に追加し、
 * deleteTrigger で取り除く。vi.stubGlobal('ScriptApp', fake.ScriptApp) で使う。
 */
export function createFakeScriptApp(initial: readonly string[] = []) {
  let seq = 0;
  const triggers: FakeTrigger[] = [];
  const make = (handler: string, calls: readonly string[]): FakeTrigger => {
    const id = `t${++seq}`;
    return { id, handler, calls, getHandlerFunction: () => handler, getUniqueId: () => id };
  };
  for (const h of initial) triggers.push(make(h, ['preexisting']));

  const newTrigger = vi.fn((handler: string) => {
    const calls: string[] = [];
    const step = (name: string) => (n: number) => {
      calls.push(`${name}(${n})`);
      return clock;
    };
    const clock = {
      everyMinutes: step('everyMinutes'),
      everyHours: step('everyHours'),
      everyDays: step('everyDays'),
      atHour: step('atHour'),
      create: () => {
        const t = make(handler, calls);
        triggers.push(t);
        return t;
      },
    };
    return { timeBased: () => clock };
  });
  const deleteTrigger = vi.fn((t: FakeTrigger) => {
    const i = triggers.findIndex((x) => x.id === t.id);
    if (i < 0) throw new Error(`no such trigger ${t.id}`);
    triggers.splice(i, 1);
  });
  const getProjectTriggers = vi.fn(() => [...triggers]);

  return {
    triggers,
    newTrigger,
    deleteTrigger,
    getProjectTriggers,
    ScriptApp: { newTrigger, deleteTrigger, getProjectTriggers } as unknown as typeof ScriptApp,
  };
}
