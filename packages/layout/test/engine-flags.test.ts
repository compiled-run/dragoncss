// Node 24's V8 13.6 Maglev on-stack replacement can read another object's field when a GC lands during the compile (dragoncss#807).
import { describe, expect, it } from 'vitest';

describe('test workers run without Maglev', () => {
  it('every vitest worker gets --no-maglev', () => {
    expect(process.execArgv).toContain('--no-maglev');
  });
});
