import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { env } from "./config/env";
import { adminService } from "./services/adminService";
import { logger } from "./utils/logger";

async function bootstrap(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  await adminService.ensureDefaultDepartmentsAndRoutings();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info("Backend API server started", {
      port: env.PORT,
      env: env.NODE_ENV,
      docs: `http://localhost:${env.PORT}/api-docs`,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info("Shutdown signal received", { signal });
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

if (require.main === module) {
  bootstrap().catch((err) => {
    logger.error("Failed to start backend server", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}

export { createApp };
