import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/civic_issue_platform"),
  JWT_ACCESS_SECRET: z.string().min(16).default("dev_access_secret_replace_in_production_32chars"),
  JWT_REFRESH_SECRET: z.string().min(16).default("dev_refresh_secret_replace_in_production_32chars"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  COOKIE_DOMAIN: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(""),
  CLOUDINARY_API_KEY: z.string().optional().default(""),
  CLOUDINARY_API_SECRET: z.string().optional().default(""),
  MAX_IMAGE_UPLOAD_MB: z.coerce.number().positive().default(5),
  ML_SERVICE_URL: z.string().default("http://127.0.0.1:8000"),
  ML_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  DUPLICATE_GEO_RADIUS_METERS: z.coerce.number().positive().default(150),
  DUPLICATE_TIME_WINDOW_HOURS: z.coerce.number().positive().default(72),
  DUPLICATE_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.55),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid backend environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const PLACEHOLDER_SECRETS = new Set([
  "dev_access_secret_replace_in_production_32chars",
  "dev_refresh_secret_replace_in_production_32chars",
  "replace_with_strong_64_char_random_hex_secret",
  "replace_with_different_64_char_random_hex_secret",
]);

export function validateProductionConfig(config: z.infer<typeof envSchema>): void {
  if (config.NODE_ENV !== "production") return;

  const issues: string[] = [];
  if (
    PLACEHOLDER_SECRETS.has(config.JWT_ACCESS_SECRET) ||
    config.JWT_ACCESS_SECRET.length < 32
  ) {
    issues.push("JWT_ACCESS_SECRET must be a non-default secret of at least 32 characters in production.");
  }
  if (
    PLACEHOLDER_SECRETS.has(config.JWT_REFRESH_SECRET) ||
    config.JWT_REFRESH_SECRET.length < 32
  ) {
    issues.push("JWT_REFRESH_SECRET must be a non-default secret of at least 32 characters in production.");
  }
  if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
    issues.push("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production.");
  }
  if (config.MONGODB_URI.includes("<username>") || config.MONGODB_URI.includes("<password>")) {
    issues.push("MONGODB_URI contains template placeholders.");
  }

  if (issues.length > 0) {
    throw new Error(`Invalid production configuration: ${issues.join(" ")}`);
  }
}

validateProductionConfig(parsed.data);

export const env = parsed.data;
