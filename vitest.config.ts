import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['dragon-internal', 'module', 'node', 'import', 'default'] },
  ssr: { resolve: { conditions: ['dragon-internal', 'module', 'node', 'import', 'default'] } },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    globalSetup: ['scripts/vitest-tmpdir.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Node 24's V8 13.6 can miscompile a Maglev on-stack replacement when a GC lands during the compile, so a field read returns another object's value (dragoncss#807).
    execArgv: ['--no-maglev'],
  },
});
