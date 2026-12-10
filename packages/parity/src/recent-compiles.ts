// Every fixture's compile kept for a whole process held 1.4 GB in lanes-host, its whole heap on the xcode-27 runner.

/** How many compiles a cache keeps: a walk over the cases reads a fixture's compiles (both directions) together. */
export const RECENT_COMPILES = 4;

/** A cache of the last RECENT_COMPILES values by key, the least recently used dropped first: make runs again for a dropped key. */
export function recentCompiles<V>(): (key: string, make: () => V) => V {
  const recent = new Map<string, V>();
  return (key, make) => {
    const v = recent.has(key) ? (recent.get(key) as V) : make();
    recent.delete(key);
    recent.set(key, v);
    if (recent.size > RECENT_COMPILES) recent.delete(recent.keys().next().value as string);
    return v;
  };
}
