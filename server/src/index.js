import { config } from './config.js';
import { connectDb, seedBaseData } from './db.js';
import { createApp } from './app.js';

await connectDb();
await seedBaseData();

createApp().listen(config.port, () => {
  console.log(`${config.appName} API listening on http://localhost:${config.port}`);
});
