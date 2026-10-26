import { Router } from 'express';
import { z } from 'zod';
import { PushSubscription } from '../models/Push.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const subSchema = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith('https://'), 'Push endpoints are https'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

router.post('/subscribe', requireAuth, async (req, res) => {
  const sub = subSchema.parse(req.body);
  // The same phone can move between accounts (log out, log in as someone else): the endpoint follows the latest login.
  await PushSubscription.updateOne(
    { endpoint: sub.endpoint },
    { $set: { user: req.user._id, keys: sub.keys, failCount: 0 } },
    { upsert: true },
  );
  res.json({ ok: true });
});

router.post('/unsubscribe', requireAuth, async (req, res) => {
  const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
  await PushSubscription.deleteOne({ endpoint, user: req.user._id });
  res.json({ ok: true });
});

const prefsOf = (u) => ({
  daily: u.pushPrefs?.daily !== false,
  replies: u.pushPrefs?.replies !== false,
  petitions: u.pushPrefs?.petitions !== false,
  pact: u.pushPrefs?.pact !== false,
});

router.get('/prefs', requireAuth, (req, res) => res.json({ prefs: prefsOf(req.user) }));

router.patch('/prefs', requireAuth, async (req, res) => {
  const body = z.object({ daily: z.boolean(), replies: z.boolean(), petitions: z.boolean(), pact: z.boolean() }).partial().parse(req.body);
  for (const [k, v] of Object.entries(body)) req.user.set(`pushPrefs.${k}`, v);
  await req.user.save();
  res.json({ prefs: prefsOf(req.user) });
});

export default router;
