import mongoose from "mongoose";
import { logger } from "../utils/logger";

export function validateMongoUri(uri: string): boolean {
  const trimmed = (uri || "").trim();
  return /^mongodb(\+srv)?:\/\/.+/.test(trimmed);
}

function redactMongoCredentials(message: string): string {
  return message.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, "mongodb$1://***:***@");
}

export async function connectDatabase(mongoUri: string): Promise<typeof mongoose> {
  if (!validateMongoUri(mongoUri)) {
    throw new Error("Invalid MONGODB_URI format. Expected mongodb:// or mongodb+srv:// URI.");
  }

  mongoose.set("strictQuery", true);
  try {
    const conn = await mongoose.connect(mongoUri, {
      autoIndex: true,
      serverSelectionTimeoutMS: 10000,
    });
    logger.info("Connected to MongoDB", { host: conn.connection.host, name: conn.connection.name });
    return conn;
  } catch (err) {
    const safeMsg = redactMongoCredentials(err instanceof Error ? err.message : String(err));
    logger.error("MongoDB connection failed", { error: safeMsg });
    throw new Error(`MongoDB connection failed: ${safeMsg}`);
  }
}

export async function verifyDatabaseIndexes(): Promise<void> {
  const models = Object.values(mongoose.models);
  await Promise.all(models.map((m) => m.syncIndexes()));
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info("Disconnected from MongoDB");
}
