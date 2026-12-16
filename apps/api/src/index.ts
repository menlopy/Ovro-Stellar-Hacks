import { config } from "./config/env";
import { initDatabase, getDbMode } from "./db";
import { seedIfEmpty } from "./db/seed";
import { createApp } from "./app";

async function bootstrap() {
  await initDatabase();
  await seedIfEmpty();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(
      `[OVRO API] Listening on http://localhost:${config.port} (db=${getDbMode()}, stellar=${config.stellar.network})`
    );
  });
}

bootstrap().catch((err) => {
  console.error("[OVRO API] Fatal startup error:", err);
  process.exit(1);
});
