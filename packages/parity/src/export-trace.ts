// An export's stage timings and sizes on stderr (DRAGON_EXPORT_TRACE=1), and the bound past which a table's bytes stop the export.
import { performance } from 'node:perf_hooks';

const started = performance.now();

/** Writes one stage line when DRAGON_EXPORT_TRACE is set: seconds since the process began, the stage, and its numbers. */
export function traceStage(stage: string, fields: Readonly<Record<string, string | number | boolean | null>> = {}): void {
  if (process.env['DRAGON_EXPORT_TRACE'] === undefined || process.env['DRAGON_EXPORT_TRACE'] === '0') return;
  const at = ((performance.now() - started) / 1000).toFixed(1);
  process.stderr.write(`export ${at.padStart(7)} s ${stage}${Object.entries(fields).map(([k, v]) => ` ${k}=${String(v)}`).join('')}\n`);
}

/** The JSON bytes one export may hold: DRAGON_EXPORT_MAX_MB, or 128 MB, far past any page a phone reads and far below V8's string limit. */
export function exportByteBound(): number {
  const given = Number.parseFloat(process.env['DRAGON_EXPORT_MAX_MB'] ?? '');
  return (Number.isFinite(given) && given > 0 ? given : 128) * 1e6;
}

/** Counts a table's JSON bytes as its entries are made, and throws (with the stack of the entry that crossed it) past the bound. */
export function byteBudget(what: string): { readonly add: (entry: unknown, label: string) => void; readonly total: () => number } {
  const bound = exportByteBound();
  let total = 0;
  return {
    add(entry, label) {
      total += JSON.stringify(entry)?.length ?? 0;
      if (total > bound) throw new Error(`${what}: ${label} brings the export to ${(total / 1e6).toFixed(1)} MB of JSON, past the ${(bound / 1e6).toFixed(0)} MB bound (DRAGON_EXPORT_MAX_MB)\n${new Error().stack ?? ''}`);
    },
    total: () => total,
  };
}
