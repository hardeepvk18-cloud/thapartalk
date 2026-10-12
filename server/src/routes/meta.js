import { Router } from 'express';
import { config } from '../config.js';
import { RULES, HOSTELS, YEARS, FLAG_REASONS } from '../constants.js';
import { Space } from '../models/Space.js';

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
          slug: s.slug, name: s.name, icon: s.icon, description: s.description,
          ghostDefault: s.ghostDefault, allowContact: s.allowContact,
        })),
        hostels: HOSTELS,
        years: YEARS,
        flagReasons: FLAG_REASONS,
        flagThreshold: config.flagThreshold,
        ghostPostsPerDay: config.ghostPostsPerDay,
      },
    };
  }
  res.json(cache.data);
});

export default router;
