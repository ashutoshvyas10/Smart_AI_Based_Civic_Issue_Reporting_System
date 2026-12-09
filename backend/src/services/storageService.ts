import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { cloudinary, isCloudinaryConfigured } from "../config/cloudinary";
import { AppError, BadRequestError } from "../utils/AppError";
import { logger } from "../utils/logger";

export interface StoredImageResult {
  publicId: string;
  secureUrl: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

const LOCAL_UPLOAD_ROOT = path.resolve(__dirname, "../../uploads");
const ALLOWED_SHARP_FORMATS = new Set(["jpeg", "png", "webp"]);
const SAFE_EXT_BY_FORMAT: Record<string, string> = {
  jpeg: ".jpg",
  png: ".png",
  webp: ".webp",
};

function sanitizeStorageErrorMessage(message: string): string {
  return message
    .replace(/(api_key|api_secret|signature|cloud_name)=[^\s&]+/gi, "$1=[REDACTED]")
    .slice(0, 240);
}

export const storageService = {
  getStorageStatus(): { provider: "cloudinary" | "local"; configured: boolean } {
    const configured = isCloudinaryConfigured();
    return {
      provider: configured ? "cloudinary" : "local",
      configured,
    };
  },

  async validateImageIntegrity(file: Express.Multer.File): Promise<string> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestError("Uploaded image file is empty.");
    }
    try {
      const meta = await sharp(file.buffer).metadata();
      if (!meta.format || !ALLOWED_SHARP_FORMATS.has(meta.format)) {
        throw new BadRequestError("Image file format is unsupported or corrupted.");
      }
      if (!meta.width || !meta.height || meta.width < 1 || meta.height < 1) {
        throw new BadRequestError("Uploaded image has invalid dimensions.");
      }
      return meta.format;
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      throw new BadRequestError("Uploaded image file is corrupted or unreadable.");
    }
  },

  async uploadImage(
    file: Express.Multer.File,
    folder: "civic-issues/complaints" | "civic-issues/completion-proofs" | "civic-issues/profiles"
  ): Promise<StoredImageResult> {
    const detectedFormat = await this.validateImageIntegrity(file);

    if (isCloudinaryConfigured()) {
      try {
        const result = await new Promise<{ public_id: string; secure_url: string }>((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder,
              resource_type: "image",
              allowed_formats: ["jpg", "jpeg", "png", "webp"],
              timeout: 20000,
            },
            (error, uploaded) => {
              if (error || !uploaded) {
                reject(error || new Error("Cloudinary upload returned empty response"));
                return;
              }
              resolve({ public_id: uploaded.public_id, secure_url: uploaded.secure_url });
            }
          );
          stream.end(file.buffer);
        });

        return {
          publicId: result.public_id,
          secureUrl: result.secure_url,
          originalName: path.basename(file.originalname || `upload${SAFE_EXT_BY_FORMAT[detectedFormat] || ".jpg"}`),
          mimeType: file.mimetype,
          sizeBytes: file.size,
        };
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : "Cloudinary upload failed";
        const safeMessage = sanitizeStorageErrorMessage(rawMessage);
        logger.error("Cloudinary image upload failed", { folder, error: safeMessage });
        throw new AppError(
          `Image upload failed: ${safeMessage}`,
          502,
          "STORAGE_UPLOAD_FAILED"
        );
      }
    }

    // Local disk fallback for development/test when Cloudinary credentials are absent
    const safeSubdir = folder.replace(/\//g, path.sep);
    const targetDir = path.join(LOCAL_UPLOAD_ROOT, safeSubdir);
    await fs.mkdir(targetDir, { recursive: true });
    const ext = SAFE_EXT_BY_FORMAT[detectedFormat] || ".jpg";
    const id = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
    const filename = `${id}${ext}`;
    await fs.writeFile(path.join(targetDir, filename), file.buffer);

    return {
      publicId: `${folder}/${id}`,
      secureUrl: `/uploads/${folder}/${filename}`,
      originalName: path.basename(file.originalname || filename),
      mimeType: file.mimetype,
      sizeBytes: file.size,
    };
  },
};
