import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { Canteen } from '../models/Canteen.js';
import { HttpError } from '../lib/http.js';
import { requireAuth, requireMember } from '../middleware/auth.js';
import { hit } from '../middleware/rateLimit.js';

const router = Router();

function view(c) {
  const fresh = c.lastReportAt && Date.now() - c.lastReportAt.getTime() < config.canteenStatusTtlMs;
  return {
    slug: c.slug,
    name: c.name,
    area: c.area,
    status: fresh ? c.lastStatus : 'unknown',
    confirmations: fresh ? c.confirmations : 0,
    lastReportAt: c.lastReportAt || null,
  };
}

router.get('/', requireAuth, async (req, res) => {
  const canteens = await Canteen.find().sort({ order: 1 });
  res.json({ canteens: canteens.map(view) });
});

router.post('/:slug/report', requireMember, async (req, res) => {
  const { status } = z.object({ status: z.enum(['open', 'closed']) }).parse(req.body);
  const slug = String(req.params.slug);
  if (!hit('canteen-report', `${req.user._id}:${slug}`, 10 * 60 * 1000, 1)) {
    throw new HttpError(429, 'You reported this canteen recently — thanks!');
  }
  const windowStart = new Date(Date.now() - config.canteenStatusTtlMs);
  // Same status within the window → one more confirmation; a change resets the count to 1.
  const updated = await Canteen.findOneAndUpdate(
    { slug },
    [
      {
        $set: {
          confirmations: {
            $cond: [
              { $and: [{ $eq: ['$lastStatus', status] }, { $gte: ['$lastReportAt', windowStart] }] },
              { $add: ['$confirmations', 1] },
              1,
            ],
          },
          lastStatus: status,
          lastReportAt: '$$NOW',
        },
      },
    ],
    { new: true },
  );
  if (!updated) throw new HttpError(404, 'Unknown canteen');
  res.json({ canteen: view(updated) });
});

export default router;
