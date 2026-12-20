import { buildApp } from './app.js';
import { loadConfig } from './config.js';

// Entry point: load config, build the app and start listening.
const config = loadConfig();
const app = buildApp(config);

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

// Shut down cleanly when Docker stops the container.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
