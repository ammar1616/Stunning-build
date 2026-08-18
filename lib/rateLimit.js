export function rateLimit({ windowMs = 60_000, max = 12, message } = {}) {
  const hits = new Map();

  return function rateLimitMiddleware(req, res, next) {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.ip || "unknown";
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);

    if (recent.length >= max) {
      res.status(429).json({ error: message || "Too many requests. Slow down and try again in a minute." });
      return;
    }

    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 10_000) {
      for (const [key, value] of hits) {
        if (value.every((t) => now - t >= windowMs)) hits.delete(key);
      }
    }
    next();
  };
}