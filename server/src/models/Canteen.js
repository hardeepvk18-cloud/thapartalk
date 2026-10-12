import mongoose from 'mongoose';

const canteenSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  area: String,
  order: { type: Number, default: 0 },
  lastStatus: { type: String, enum: ['open', 'closed'] },
  lastReportAt: Date,
  // How many students reported the same status in a row within the window.
  confirmations: { type: Number, default: 0 },
});

export const Canteen = mongoose.model('Canteen', canteenSchema);
