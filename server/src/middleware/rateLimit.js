import { HttpError } from '../lib/http.js';

// Sliding-window limiter kept in process memory. Fine for a single server; move it to Redis
// (same interface) once you run more than one instance.

const buckets = new Map();

/** Records a hit and returns true if it's within the limit. */
export function hit(name, key, windowMs, max) {
  const id = `${name}:${key}`;
  const now = Date.now();
  const recent = (buckets.get(id) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    buckets.set(id, recent);
    return false;
  }
  recent.push(now);
  buckets.set(id, recent);
  return true;
}

export function rateLimit({ name, windowMs, max, key = (req) => req.user?._id?.toString() || req.ip, message, skip }) {
  return (req, res, next) => {
    if (skip?.(req)) return next();
    if (!hit(name, key(req), windowMs, max)) {
      throw new HttpError(429, message || 'Slow down a little and try again soon');
    }
    next();
  };
}

export function resetRateLimits() {
  buckets.clear();
}

setInterval(() => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [id, times] of buckets) {
    if (!times.length || times[times.length - 1] < cutoff) buckets.delete(id);
  }
}, 10 * 60 * 1000).unref();
