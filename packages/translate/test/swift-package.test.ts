import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { swiftTool } from '../src/native.ts';
import { SWIFT_ENGINE_FLAGS } from '../src/templates.ts';

const committed = join(import.meta.dirname, '../../layout/generated/swift/Package.swift');

describe('the generated SwiftPM manifest', () => {
  it.runIf(process.platform === 'darwin')('builds the engine target with the engine flags, as SwiftPM reads the committed manifest', () => {
    expect(swiftTool(), 'swiftc is part of Xcode on the macOS reference machine').not.toBeNull();
    const dir = mkdtempSync(join(tmpdir(), 'dragon-package-'));
    try {
      copyFileSync(committed, join(dir, 'Package.swift'));
      const r = spawnSync('swift', ['package', 'dump-package'], { cwd: dir, encoding: 'utf8', env: { ...process.env, TMPDIR: dir } });
      expect(r.status, r.stderr).toBe(0);
      const targets = JSON.parse(r.stdout).targets as { name: string; settings: { tool: string; kind: { unsafeFlags?: { _0: string[] } } }[] }[];
      const flags = (name: string) => targets.find((t) => t.name === name)?.settings.flatMap((s) => (s.tool === 'swift' ? s.kind.unsafeFlags?._0 ?? [] : []));
      expect(flags('DragonLayout')).toEqual([...SWIFT_ENGINE_FLAGS]);
      expect(flags('DragonLayoutHarness')).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
