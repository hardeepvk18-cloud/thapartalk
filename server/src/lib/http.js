import mongoose from 'mongoose';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function assertObjectId(id, what = 'item') {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, `That ${what} doesn't exist`);
  return new mongoose.Types.ObjectId(String(id));
}

export function encodeCursor(value, id) {
  return Buffer.from(JSON.stringify({ v: value, id: String(id) })).toString('base64url');
}

export function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!mongoose.isValidObjectId(parsed.id)) return null;
    return { v: parsed.v, id: new mongoose.Types.ObjectId(parsed.id) };
  } catch {
    return null;
  }
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path?.join('.');
    return res.status(400).json({ error: field ? `${field}: ${first.message}` : first?.message || 'Invalid input' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'That already exists' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request too large' });
  }
  if (err?.name === 'MulterError') {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Image too large (max 8 MB)' : 'Upload failed' });
  }
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on our side' });
}
