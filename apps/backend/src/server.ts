import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db.js';

// Entry point: load config, connect to the database, build the app and start listening.
const config = loadConfig();
const db = createDb(config.databaseUrl);
const app = await buildApp({ config, db });

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

// Shut down cleanly when Docker stops the container.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app
      .close()
      .then(() => db.$disconnect())
      .then(() => process.exit(0));
  });
}
