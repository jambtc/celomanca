/** Cloudflare rate limiting binding (wrangler.jsonc "ratelimits"). */
export type RateLimiter = { limit: (options: { key: string }) => Promise<{ success: boolean }> }

/** True when the key is still under its limit. A missing binding (unit tests) does not block. */
export async function underLimit(limiter: RateLimiter | undefined, key: string): Promise<boolean> {
  if (!limiter) return true
  return (await limiter.limit({ key })).success
}
