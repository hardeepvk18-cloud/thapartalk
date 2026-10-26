import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function secret(name, devFallback) {
  if (env[name]) return env[name];
  if (isProd) throw new Error(`${name} must be set in production`);
  return devFallback;
}

const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export const config = {
  appName: env.APP_NAME || 'ThaparTalk',
  isProd,
  isTest,
  port: Number(env.PORT || 4000),
  mongoUri: env.MONGO_URI || 'mongodb://127.0.0.1:27017/thapartalk',

  // Changing EMAIL_HASH_SECRET after launch orphans every account. Set it once, keep it safe.
  jwtSecret: secret('JWT_SECRET', 'dev-only-jwt-secret'),
  emailHashSecret: secret('EMAIL_HASH_SECRET', 'dev-only-email-hash-secret'),
  sessionDays: 60,

  allowedDomain: (env.ALLOWED_EMAIL_DOMAIN || 'thapar.edu').toLowerCase(),
  clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  adminEmails: list(env.ADMIN_EMAILS).map((e) => e.toLowerCase()),

  smtp: {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM || `${env.APP_NAME || 'ThaparTalk'} <no-reply@example.com>`,
  },

  flagThreshold: Number(env.FLAG_THRESHOLD || 5),
  ghostPostsPerDay: Number(env.GHOST_POSTS_PER_DAY || 3),
  ogBadgeLimit: Number(env.OG_BADGE_LIMIT || 500),

  // Shown on the Privacy, Terms and Grievance pages. Set both before launch.
  contactEmail: env.CONTACT_EMAIL || '',
  // How long a snap stays up. 72 while the campus is still finding the app; set SNAP_HOURS=24 once it's busy.
  snapHours: Math.min(168, Math.max(1, Number(env.SNAP_HOURS) || 72)),
  grievanceOfficer: env.GRIEVANCE_OFFICER || '',

  // Web push. Generate once with `npm run vapid` and keep them: changing keys drops every subscription.
  vapid: {
    publicKey: env.VAPID_PUBLIC_KEY || '',
    privateKey: env.VAPID_PRIVATE_KEY || '',
    subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
  },
  canteenStatusTtlMs: 2 * 60 * 60 * 1000,

  // TIET roll numbers are 9 digits starting with 1 (e.g. 102203456). Override if the format changes.
  rollNumberRegex: env.ROLL_NUMBER_REGEX || '(?<!\\d)1\\d{8}(?!\\d)',

  uploadDir: path.resolve(__dirname, '..', env.UPLOAD_DIR || 'uploads'),
  clientDist: path.resolve(__dirname, '..', '..', 'client', 'dist'),
};
