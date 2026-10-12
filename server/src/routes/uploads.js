import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { config } from '../config.js';
import { HttpError } from '../lib/http.js';
import { requireMember } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 4 },
});

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'upload', windowMs: 60 * 60 * 1000, max: 40, message: 'Too many uploads this hour' }),
  upload.array('images', 4),
  async (req, res) => {
    if (!req.files?.length) throw new HttpError(400, 'No images attached');
    await fs.mkdir(config.uploadDir, { recursive: true });

    const urls = [];
    for (const file of req.files) {
      let output;
      try {
        // Re-encoding strips EXIF metadata — phone photos carry GPS coordinates and device info
        // that would unmask an anonymous poster. sharp drops metadata unless told to keep it.
        output = await sharp(file.buffer, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
      } catch {
        throw new HttpError(400, `${file.originalname || 'That file'} isn't an image we can read`);
      }
      const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
      await fs.writeFile(path.join(config.uploadDir, name), output);
      urls.push(`/uploads/${name}`);
    }
    res.status(201).json({ urls });
  },
);

export default router;
