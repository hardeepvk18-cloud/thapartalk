import { config } from '../config.js';

// CSRF guard: the session cookie is SameSite=Lax, and on top of that any state-changing request
// carrying an Origin header must come from our own site.
export function checkOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return res.status(403).json({ error: 'Bad origin' });
  }
  // In development the Vite port can drift (5173 → 5174 …) when an old server is still running.
  const devLocal = !config.isProd && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const allowed = host === req.get('host') || origin === config.clientOrigin || devLocal;
  if (!allowed) return res.status(403).json({ error: 'Bad origin' });
  next();
}
