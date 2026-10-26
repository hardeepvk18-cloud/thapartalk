import { config } from './config.js';
import { connectDb, seedBaseData } from './db.js';
import { createApp } from './app.js';
import { startScheduler } from './lib/scheduler.js';
import { initPush } from './lib/push.js';

await connectDb();
await seedBaseData();

initPush();
startScheduler();

createApp().listen(config.port, () => {
  console.log(`${config.appName} API listening on http://localhost:${config.port}`);
});
