import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAS_HANDLERS } from '../scripts/gas-handlers.mjs';
import {
  describeSchedule,
  removeTriggers,
  selectManagedTriggers,
  setupTriggers,
  setupTriggersWith,
  validateSchedules,
} from '../src/triggers';
import { MANAGED_HANDLERS, TRIGGER_SCHEDULES, type TriggerSchedule } from '../src/triggers.config';
import { createFakeScriptApp } from './fakeScriptApp';

const snapshot = (triggers: readonly { handler: string; calls: readonly string[] }[]) =>
  triggers.map((t) => `${t.handler}:${t.calls.join('.')}`).sort();

describe('triggers.config', () => {
  it('schedules are valid', () => {
    expect(validateSchedules(TRIGGER_SCHEDULES, MANAGED_HANDLERS)).toEqual([]);
  });

  it('every managed handler is a public GAS handler (no typos)', () => {
    for (const h of MANAGED_HANDLERS) expect(GAS_HANDLERS).toContain(h);
    for (const s of TRIGGER_SCHEDULES) expect(GAS_HANDLERS).toContain(s.handler);
  });

  it('does not manage the trigger maintenance handlers themselves', () => {
    expect(MANAGED_HANDLERS).not.toContain('setupTriggers');
    expect(MANAGED_HANDLERS).not.toContain('removeTriggers');
  });
});

describe('validateSchedules', () => {
  const managed = ['a', 'b'];

  it('rejects intervals GAS does not accept', () => {
    const bad = [
      { handler: 'a', type: 'everyMinutes', minutes: 7 },
      { handler: 'b', type: 'everyHours', hours: 3 },
    ] as unknown as TriggerSchedule[];
    const errors = validateSchedules(bad, managed);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/minutes must be one of 1, 5, 10, 15, 30/);
    expect(errors[1]).toMatch(/hours must be one of 1, 2, 4, 6, 8, 12/);
  });

  it('rejects bad everyDays values', () => {
    expect(validateSchedules([{ handler: 'a', type: 'everyDays', days: 0, atHour: 24 }], managed)).toHaveLength(2);
    expect(validateSchedules([{ handler: 'a', type: 'everyDays', days: 1.5, atHour: -1 }], managed)).toHaveLength(2);
    expect(validateSchedules([{ handler: 'a', type: 'everyDays', days: 2, atHour: 0 }], managed)).toEqual([]);
  });

  it('rejects unmanaged and duplicated handlers', () => {
    const errors = validateSchedules(
      [
        { handler: 'x', type: 'everyMinutes', minutes: 5 },
        { handler: 'a', type: 'everyMinutes', minutes: 5 },
        { handler: 'a', type: 'everyHours', hours: 1 },
      ],
      managed,
    );
    expect(errors).toEqual(['schedule "x": handler is not in MANAGED_HANDLERS', 'schedule "a": duplicated handler']);
  });

  it('rejects unknown types', () => {
    const bad = [{ handler: 'a', type: 'onMailReceived' }] as unknown as TriggerSchedule[];
    expect(validateSchedules(bad, managed)).toEqual(['schedule "a": unknown type onMailReceived']);
  });
});

describe('describeSchedule / selectManagedTriggers', () => {
  it('describes schedules', () => {
    expect(TRIGGER_SCHEDULES.map(describeSchedule)).toEqual([
      'autoLabelNewMail: every 10 min',
      'insertRecurringEvents: every 1 day(s) at 4:00-4:59',
      'cleanupMail: every 1 day(s) at 3:00-3:59',
    ]);
    expect(describeSchedule({ handler: 'a', type: 'everyHours', hours: 6 })).toBe('a: every 6 h');
  });

  it('selects only managed triggers', () => {
    const t = (h: string) => ({ h, getHandlerFunction: () => h });
    expect(selectManagedTriggers([t('a'), t('other'), t('b'), t('a')], ['a', 'b']).map((x) => x.h)).toEqual([
      'a',
      'b',
      'a',
    ]);
  });
});

describe('setupTriggers / removeTriggers', () => {
  const log = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('Logger', { log });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    log.mockReset();
  });

  it('creates the configured time-driven triggers', () => {
    const fake = createFakeScriptApp();
    vi.stubGlobal('ScriptApp', fake.ScriptApp);

    setupTriggers();

    expect(snapshot(fake.triggers)).toEqual([
      'autoLabelNewMail:everyMinutes(10)',
      'cleanupMail:everyDays(1).atHour(3)',
      'insertRecurringEvents:everyDays(1).atHour(4)',
    ]);
    expect(fake.deleteTrigger).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
  });

  it('is idempotent: running twice leaves exactly one trigger per handler', () => {
    const fake = createFakeScriptApp();
    vi.stubGlobal('ScriptApp', fake.ScriptApp);

    setupTriggers();
    const first = snapshot(fake.triggers);
    setupTriggers();

    expect(snapshot(fake.triggers)).toEqual(first);
    expect(fake.triggers).toHaveLength(TRIGGER_SCHEDULES.length);
    expect(fake.deleteTrigger).toHaveBeenCalledTimes(TRIGGER_SCHEDULES.length);
  });

  it('replaces duplicated/stale managed triggers and keeps unmanaged ones', () => {
    const fake = createFakeScriptApp(['autoLabelNewMail', 'autoLabelNewMail', 'cleanupMail', 'myOtherFunction']);
    vi.stubGlobal('ScriptApp', fake.ScriptApp);

    setupTriggers();

    expect(snapshot(fake.triggers)).toEqual([
      'autoLabelNewMail:everyMinutes(10)',
      'cleanupMail:everyDays(1).atHour(3)',
      'insertRecurringEvents:everyDays(1).atHour(4)',
      'myOtherFunction:preexisting',
    ]);
  });

  it('removes triggers of managed handlers that are no longer scheduled', () => {
    const fake = createFakeScriptApp(['a', 'b']);
    vi.stubGlobal('ScriptApp', fake.ScriptApp);

    setupTriggersWith([{ handler: 'a', type: 'everyHours', hours: 2 }], ['a', 'b']);

    expect(snapshot(fake.triggers)).toEqual(['a:everyHours(2)']);
  });

  it('does not touch existing triggers when the config is invalid', () => {
    const fake = createFakeScriptApp(['a']);
    vi.stubGlobal('ScriptApp', fake.ScriptApp);

    expect(() => setupTriggersWith([{ handler: 'a', type: 'everyDays', days: 1, atHour: 25 }], ['a'])).toThrow(
      /atHour must be an integer 0-23/,
    );
    expect(fake.getProjectTriggers).not.toHaveBeenCalled();
    expect(fake.deleteTrigger).not.toHaveBeenCalled();
    expect(fake.newTrigger).not.toHaveBeenCalled();
    expect(snapshot(fake.triggers)).toEqual(['a:preexisting']);
  });

  it('removeTriggers deletes every project trigger', () => {
    const fake = createFakeScriptApp(['myOtherFunction']);
    vi.stubGlobal('ScriptApp', fake.ScriptApp);
    setupTriggers();

    removeTriggers();

    expect(fake.triggers).toEqual([]);
    expect(log).toHaveBeenLastCalledWith('removeTriggers: deleted 4 trigger(s)');
  });
});
