import { User } from '../models/User.js';
import { SESSION_COOKIE, readSession } from '../lib/identity.js';
import { HttpError } from '../lib/http.js';
import { markActive } from '../lib/analytics.js';

export async function loadUser(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  const session = token && readSession(token);
  if (session?.uid) {
    const user = await User.findById(session.uid);
    if (user) {
      req.user = user;
      if (user.onboarded && !user.desk) markActive(user._id);
      // Throttled write so every request doesn't hit the DB twice.
      if (!user.lastActiveAt || Date.now() - user.lastActiveAt.getTime() > 5 * 60 * 1000) {
        User.updateOne({ _id: user._id }, { $set: { lastActiveAt: new Date() } }).catch(() => {});
      }
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Log in with your college email first');
  next();
}

/** Logged in, finished onboarding (accepted rules) and not banned. Required for anything that writes content. */
export function requireMember(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Log in with your college email first');
  if (!req.user.onboarded) throw new HttpError(403, 'Finish setting up your profile first');
  if (req.user.isBanned()) {
    throw new HttpError(403, `You're banned until ${req.user.bannedUntil.toDateString()}`);
  }
  next();
}

export function requireMod(req, res, next) {
  if (!req.user || !['mod', 'admin'].includes(req.user.role)) throw new HttpError(403, 'Mods only');
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') throw new HttpError(403, 'Admins only');
  next();
}
