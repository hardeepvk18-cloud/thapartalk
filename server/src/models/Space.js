import mongoose from 'mongoose';

const spaceSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  icon: String,
  hue: { type: Number, default: 220 },
  description: String,
  order: { type: Number, default: 0 },
  ghostDefault: { type: Boolean, default: false },
  // Spaces where a seller may put their own phone number in a non-ghost post.
  allowContact: { type: Boolean, default: false },
});

export const Space = mongoose.model('Space', spaceSchema);
