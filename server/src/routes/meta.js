import { Router } from 'express';
import { config } from '../config.js';
import { RULES, HOSTELS, YEARS, FLAG_REASONS } from '../constants.js';
import { Space } from '../models/Space.js';
import { User } from '../models/User.js';
import { countVisit } from '../lib/analytics.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

let cache = null;

router.get('/', async (req, res) => {
  if (!cache || Date.now() - cache.at > 60_000) {
    const spaces = await Space.find().sort({ order: 1 }).lean();
    cache = {
      at: Date.now(),
      data: {
        appName: config.appName,
        allowedDomain: config.allowedDomain,
        rules: RULES,
        spaces: spaces.map((s) => ({
          slug: s.slug, name: s.name, icon: s.icon, hue: s.hue, description: s.description,
          ghostDefault: s.ghostDefault, allowContact: s.allowContact,
        })),
        hostels: HOSTELS,
        years: YEARS,
        flagReasons: FLAG_REASONS,
        flagThreshold: config.flagThreshold,
        ghostPostsPerDay: config.ghostPostsPerDay,
        legal: { contactEmail: config.contactEmail || null, grievanceOfficer: config.grievanceOfficer || null, updated: '2026-10-15' },
        pushPublicKey: config.vapid.publicKey && config.vapid.privateKey ? config.vapid.publicKey : null,
      },
    };
  }
  res.json(cache.data);
});

// Sidebar numbers, like a subreddit's "members" and "online".
let statsCache = null;
router.get('/stats', async (req, res) => {
  if (!statsCache || Date.now() - statsCache.at > 30_000) {
    const [members, online] = await Promise.all([
      User.countDocuments({ onboarded: true, desk: null }),
      User.countDocuments({ lastActiveAt: { $gte: new Date(Date.now() - 15 * 60 * 1000) } }),
    ]);
    const total = await User.estimatedDocumentCount();
    statsCache = {
      at: Date.now(),
      data: { members, online: Math.max(online, req.user ? 1 : 0), ogLeft: Math.max(0, config.ogBadgeLimit - total), ogLimit: config.ogBadgeLimit },
    };
  }
  res.json(statsCache.data);
});

// One count per browser session (the client sends it once), tagged with the ?ref= it arrived with.
router.post('/visit', rateLimit({ name: 'visit', windowMs: 60 * 60 * 1000, max: 20, key: (req) => req.ip }), async (req, res) => {
  await countVisit(req.body?.ref);
  res.json({ ok: true });
});

export default router;
