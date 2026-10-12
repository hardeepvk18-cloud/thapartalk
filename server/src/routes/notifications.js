import { Router } from 'express';
import { Notification } from '../models/misc.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const rows = await Notification.find({ user: req.user._id }).sort({ _id: -1 }).limit(50).lean();
  res.json({
    notifications: rows.map((n) => ({ id: String(n._id), type: n.type, text: n.text, link: n.link, read: n.read, createdAt: n.createdAt })),
  });
});

router.get('/unread-count', requireAuth, async (req, res) => {
  res.json({ count: await Notification.countDocuments({ user: req.user._id, read: false }) });
});

router.post('/read-all', requireAuth, async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
  res.json({ ok: true });
});

export default router;
