import mongoose from 'mongoose';
import { config } from './config.js';
import { SPACES, CANTEENS } from './constants.js';
import { Space } from './models/Space.js';
import { Canteen } from './models/Canteen.js';

export async function connectDb(uri = config.mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
}

export async function seedBaseData() {
  await Promise.all([
    ...SPACES.map((s, order) =>
      Space.updateOne(
        { slug: s.slug },
        { $set: { ...s, order, ghostDefault: !!s.ghostDefault, allowContact: !!s.allowContact } },
        { upsert: true },
      ),
    ),
    ...CANTEENS.map((c, order) =>
      Canteen.updateOne({ slug: c.slug }, { $set: { name: c.name, area: c.area, order } }, { upsert: true }),
    ),
  ]);
}
