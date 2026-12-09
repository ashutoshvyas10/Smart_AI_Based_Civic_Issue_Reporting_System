import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import path from "path";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
import { openApiSpec } from "./config/swagger";
import { errorHandler, notFoundHandler } from "./middleware/errorMiddleware";
import { apiRateLimiter } from "./middleware/rateLimitMiddleware";
import { nosqlSanitizeMiddleware } from "./middleware/sanitizeMiddleware";
import apiV1Router from "./routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  app.use(cookieParser());
  app.use(nosqlSanitizeMiddleware);

  // Serve local upload fallback assets safely when Cloudinary is unconfigured
  app.use("/uploads", express.static(path.resolve(__dirname, "../uploads")));

  // OpenAPI / Swagger UI
  app.get("/api-docs.json", (_req, res) => {
    res.json(openApiSpec);
  });
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use("/api/v1", apiRateLimiter, apiV1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
