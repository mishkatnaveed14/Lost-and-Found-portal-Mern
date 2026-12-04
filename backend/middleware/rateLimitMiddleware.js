const buckets = new Map();

// Periodic cleanup to prevent unbounded memory growth
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

/**
 * Creates a sliding/fixed-window IP + optional email key rate limiter.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 10,
  keyPrefix = 'rl',
  message = 'Too many requests. Please wait before trying again.',
  includeEmailInKey = false,
} = {}) {
  return function rateLimitMiddleware(req, res, next) {
    const ip =
      req.ip ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : '') ||
      req.socket?.remoteAddress ||
      'unknown';

    const emailPart =
      includeEmailInKey && typeof req.body?.email === 'string'
        ? `:${req.body.email.trim().toLowerCase().slice(0, 140)}`
        : '';

    const key = `${keyPrefix}:${ip}${emailPart}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (existing.count >= max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        message: `${message} Please try again in ${Math.ceil(retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds,
      });
    }

    existing.count += 1;
    return next();
  };
}
