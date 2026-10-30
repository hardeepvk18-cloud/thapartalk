import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

export function isAllowedEmail(email) {
  const parts = normalizeEmail(email).split('@');
  return parts.length === 2 && parts[0].length > 0 && parts[1] === config.allowedDomain;
}

// Keyed hash: without the server secret, a leaked DB can't be matched back to emails by
// hashing a list of known college addresses.
export function hashEmail(email) {
  return crypto.createHmac('sha256', config.emailHashSecret).update(normalizeEmail(email)).digest('hex');
}

export function hashOtp(code, emailHash) {
  return crypto.createHmac('sha256', config.emailHashSecret).update(`${emailHash}:${code}`).digest('hex');
}

export function generateOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export const SESSION_COOKIE = 'tt_session';

export function setSessionCookie(res, user) {
  const token = jwt.sign({ uid: user._id.toString() }, config.jwtSecret, { expiresIn: `${config.sessionDays}d` });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function readSession(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
}

const ADJECTIVES = [
  'Sleepy', 'Hungry', 'Midnight', 'Caffeinated', 'Lost', 'Chill', 'Sassy', 'Curious', 'Broke', 'Lucky',
  'Quiet', 'Grumpy', 'Cosmic', 'Spicy', 'Lazy', 'Brave', 'Witty', 'Restless', 'Stealthy', 'Dramatic',
];
const NOUNS = [
  'Owl', 'Panda', 'Coder', 'Maggi', 'Topper', 'Backbencher', 'Fresher', 'Senior', 'Samosa', 'Chaiwala',
  'Penguin', 'Tiger', 'Llama', 'Wanderer', 'Debugger', 'Night_Rider', 'Ghost', 'Monk', 'Parrot', 'Otter',
];

export function generateHandle() {
  const pick = (arr) => arr[crypto.randomInt(0, arr.length)];
  return `${pick(ADJECTIVES)}${pick(NOUNS)}_${crypto.randomInt(10, 100)}`;
}

export function generateAvatarSeed() {
  return crypto.randomBytes(6).toString('hex');
}

export const HANDLE_REGEX = /^[A-Za-z][A-Za-z0-9_]{2,29}$/;

// Words that would let a student pass as an official account.
export const isReservedHandle = (handle) => /desk|admin|official|campustalk|thapartalk|moderator/i.test(handle);
