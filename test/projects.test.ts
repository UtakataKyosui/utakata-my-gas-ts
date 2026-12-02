import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAS_PROJECTS, projectManifest, selectProjects } from '../scripts/gas-projects.mjs';
import * as autoLabel from '../src/projects/autoLabel/main';
import * as autoLabelTriggers from '../src/projects/autoLabel/triggers';
import * as cleanup from '../src/projects/cleanup/main';
import * as cleanupTriggers from '../src/projects/cleanup/triggers';
import * as recurringEvents from '../src/projects/recurringEvents/main';
import * as recurringEventsTriggers from '../src/projects/recurringEvents/triggers';
import { validateSchedules } from '../src/triggers';
import { createFakeScriptApp } from './fakeScriptApp';

const entries: Record<string, { main: Record<string, unknown>; triggers: typeof autoLabelTriggers }> = {
  autoLabel: { main: autoLabel, triggers: autoLabelTriggers },
  recurringEvents: { main: recurringEvents, triggers: recurringEventsTriggers },
  cleanup: { main: cleanup, triggers: cleanupTriggers },
};

const SCOPE_BY_SERVICE: Record<string, string> = {
  autoLabel: 'https://mail.google.com/',
  recurringEvents: 'https://www.googleapis.com/auth/calendar',
  cleanup: 'https://mail.google.com/',
};

describe.each(GAS_PROJECTS)('project $name', ({ name, handlers }) => {
  const entry = entries[name];

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is registered in the test entry table', () => {
    expect(entry).toBeDefined();
  });

  it('exports exactly the public GAS handlers as functions', () => {
    const main = entry?.main ?? {};
    expect(Object.keys(main).sort()).toEqual([...handlers].sort());
    for (const h of handlers) expect(typeof main[h]).toBe('function');
  });

  it('has valid trigger schedules that only target its own handlers', () => {
    const { MANAGED_HANDLERS, TRIGGER_SCHEDULES } = entry?.triggers ?? autoLabelTriggers;
    expect(validateSchedules(TRIGGER_SCHEDULES, MANAGED_HANDLERS)).toEqual([]);
    for (const s of TRIGGER_SCHEDULES) expect(handlers).toContain(s.handler);
    expect(MANAGED_HANDLERS).not.toContain('setupTriggers');
    expect(MANAGED_HANDLERS).not.toContain('removeTriggers');
  });

  it('has a V8 manifest with the scopes it needs', () => {
    const manifest = JSON.parse(readFileSync(projectManifest(name), 'utf8'));
    expect(manifest.runtimeVersion).toBe('V8');
    expect(manifest.timeZone).toBe('Asia/Tokyo');
    expect(manifest.oauthScopes).toContain('https://www.googleapis.com/auth/script.scriptapp');
    expect(manifest.oauthScopes).toContain(SCOPE_BY_SERVICE[name]);
  });

  it('setupTriggers registers only its own schedules and removeTriggers clears them', () => {
    const log = vi.fn();
    const fake = createFakeScriptApp();
    vi.stubGlobal('Logger', { log });
    vi.stubGlobal('ScriptApp', fake.ScriptApp);
    const main = entry?.main as { setupTriggers(): void; removeTriggers(): void };

    main.setupTriggers();
    expect(fake.triggers.map((t) => t.handler).sort()).toEqual(
      (entry?.triggers.TRIGGER_SCHEDULES ?? []).map((s) => s.handler).sort(),
    );
    main.removeTriggers();
    expect(fake.triggers).toEqual([]);
  });
});

describe('cleanup project migration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('setupTriggers removes triggers left over from the combined project', () => {
    const fake = createFakeScriptApp(['autoLabelNewMail', 'insertRecurringEvents', 'cleanupMail']);
    vi.stubGlobal('Logger', { log: vi.fn() });
    vi.stubGlobal('ScriptApp', fake.ScriptApp);

    cleanup.setupTriggers();

    expect(fake.triggers.map((t) => `${t.handler}:${t.calls.join('.')}`)).toEqual([
      'cleanupMail:everyDays(1).atHour(3)',
    ]);
  });
});

describe('selectProjects', () => {
  it('returns all projects when unset', () => {
    expect(selectProjects(undefined)).toEqual(GAS_PROJECTS);
    expect(selectProjects('')).toEqual(GAS_PROJECTS);
  });

  it('filters by comma separated names', () => {
    expect(selectProjects('cleanup, autoLabel').map((p) => p.name)).toEqual(['autoLabel', 'cleanup']);
  });

  it('rejects unknown names', () => {
    expect(() => selectProjects('nope')).toThrow(/Unknown GAS_PROJECT: nope/);
  });
});
