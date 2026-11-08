/** Per-server-instance limit on how often something may happen for each key. */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const cutoff = now() - windowMs;
    const recent = (hits.get(key) ?? []).filter((time) => time > cutoff);
    const allowed = recent.length < limit;
    if (allowed) recent.push(now());
    if (recent.length) hits.set(key, recent);
    else hits.delete(key);
    return allowed;
  };
}
