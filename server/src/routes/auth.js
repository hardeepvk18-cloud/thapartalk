import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { Otp } from '../models/Otp.js';
import { Notification } from '../models/misc.js';
import {
  isAllowedEmail, hashEmail, hashOtp, generateOtp, normalizeEmail,
  setSessionCookie, clearSessionCookie, generateHandle, generateAvatarSeed,
} from '../lib/identity.js';
import { sendOtpEmail } from '../lib/mailer.js';
import { HttpError } from '../lib/http.js';
import { serializeMe } from '../lib/serialize.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { cleanRef } from '../lib/analytics.js';

const router = Router();

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const emailSchema = z.string().trim().toLowerCase().email().max(254);

router.post(
  '/request-otp',
  rateLimit({ name: 'otp-ip', windowMs: 60 * 60 * 1000, max: 15, key: (req) => req.ip }),
  async (req, res) => {
    const email = emailSchema.parse(req.body?.email);
    if (!isAllowedEmail(email)) throw new HttpError(400, `Use your @${config.allowedDomain} email`);

    const emailHash = hashEmail(email);
    const existing = await Otp.findOne({ emailHash });
    if (existing && Date.now() - existing.lastSentAt.getTime() < OTP_RESEND_MS) {
      throw new HttpError(429, 'A code was just sent. Wait a few seconds before asking again.');
    }

    const code = generateOtp();
    await Otp.findOneAndUpdate(
      { emailHash },
      { codeHash: hashOtp(code, emailHash), attempts: 0, lastSentAt: new Date(), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
      { upsert: true },
    );
    const { delivered } = await sendOtpEmail(email, code);
    res.json({ ok: true, ...(!delivered && !config.isProd ? { devCode: code } : {}) });
  },
);

async function createUser(emailHash, isAdmin, ref) {
  const isOG = (await User.estimatedDocumentCount()) < config.ogBadgeLimit;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await User.create({
        emailHash,
        handle: generateHandle(),
        avatarSeed: generateAvatarSeed(),
        isOG,
        role: isAdmin ? 'admin' : 'user',
        signupRef: cleanRef(ref) || undefined,
      });
    } catch (err) {
      // Generated handle collided — try another one. Any other duplicate is a real error.
      if (err?.code !== 11000 || !err.keyPattern?.handleLower) throw err;
    }
  }
  throw new HttpError(500, 'Could not create your account, try again');
}

router.post(
  '/verify-otp',
  rateLimit({ name: 'verify-ip', windowMs: 15 * 60 * 1000, max: 30, key: (req) => req.ip }),
  async (req, res) => {
    const { email, code, ref } = z
      .object({ email: emailSchema, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'), ref: z.string().max(60).optional() })
      .parse(req.body);
    if (!isAllowedEmail(email)) throw new HttpError(400, `Use your @${config.allowedDomain} email`);

    const emailHash = hashEmail(email);
    const otp = await Otp.findOne({ emailHash });
    if (!otp || otp.expiresAt < new Date()) throw new HttpError(400, 'That code expired. Ask for a new one.');
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      await otp.deleteOne();
      throw new HttpError(429, 'Too many wrong tries. Ask for a new code.');
    }

    // Atomic consume: two parallel requests with the same code can't both log in.
    const consumed = await Otp.findOneAndDelete({ emailHash, codeHash: hashOtp(code, emailHash), expiresAt: { $gt: new Date() } });
    if (!consumed) {
      await Otp.updateOne({ emailHash }, { $inc: { attempts: 1 } });
      throw new HttpError(400, 'Wrong code');
    }

    const isAdmin = config.adminEmails.includes(normalizeEmail(email));
    let user = await User.findOne({ emailHash });
    if (!user) user = await createUser(emailHash, isAdmin, ref);
    else if (isAdmin && user.role !== 'admin') {
      user.role = 'admin';
      await user.save();
    }

    setSessionCookie(res, user);
    res.json({ user: serializeMe(user, { unreadCount: 0 }) });
  },
);

router.get('/me', async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const unreadCount = await Notification.countDocuments({ user: req.user._id, read: false });
  res.json({ user: serializeMe(req.user, { unreadCount }) });
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
