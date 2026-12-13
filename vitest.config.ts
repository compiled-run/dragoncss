import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['dragon-internal', 'module', 'node', 'import', 'default'] },
  ssr: { resolve: { conditions: ['dragon-internal', 'module', 'node', 'import', 'default'] } },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    // On a fresh hosted Mac the first simctl call took 5 to 34 s and the helper's compile 16 to 22 s; inside a test they broke its limit.
    globalSetup: ['scripts/vitest-system-fonts.ts', 'scripts/vitest-tmpdir.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Node 24's V8 13.6 can miscompile a Maglev on-stack replacement when a GC lands during the compile, so a field read returns another object's value (dragoncss#807).
    execArgv: ['--no-maglev'],
  },
});
