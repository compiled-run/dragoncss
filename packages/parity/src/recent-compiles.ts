// Every fixture's compile kept for a whole process held 1.4 GB in lanes-host, its whole heap on the xcode-27 runner.

/** How many compiles a bounded cache keeps: a walk over the cases reads a fixture's compiles (both directions) together. */
export const RECENT_COMPILES = 4;

let bounded = false;

/**
 * For a process whose kept compiles would outgrow its heap (parity:lanes): from here on every compile cache keeps only its
 * RECENT_COMPILES most recent compiles, and a device case reads the facts its readers take while its compile is at hand.
 */
export function boundCompiles(): void {
  bounded = true;
}

/** Whether boundCompiles was called in this process. */
export const compilesBounded = (): boolean => bounded;

/** A cache of compiles by key, each made once; after boundCompiles only the last RECENT_COMPILES, so a dropped key is made again. */
export function recentCompiles<V>(): (key: string, make: () => V) => V {
  const kept = new Map<string, V>();
  return (key, make) => {
    const v = kept.has(key) ? (kept.get(key) as V) : make();
    kept.delete(key);
    kept.set(key, v);
    if (bounded && kept.size > RECENT_COMPILES) kept.delete(kept.keys().next().value as string);
    return v;
  };
}
