import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAS_HANDLERS } from '../scripts/gas-handlers.mjs';
import * as main from '../src/main';

describe('src/main.ts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('exports exactly the public GAS handlers', () => {
    expect(Object.keys(main).sort()).toEqual([...GAS_HANDLERS].sort());
    for (const name of GAS_HANDLERS) {
      expect(typeof (main as Record<string, unknown>)[name]).toBe('function');
    }
  });

  it('can call a handler with GAS globals stubbed', () => {
    const log = vi.fn();
    vi.stubGlobal('Logger', { log });
    main.setupTriggers();
    expect(log).toHaveBeenCalledOnce();
  });
});
