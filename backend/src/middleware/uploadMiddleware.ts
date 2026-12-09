import multer from "multer";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_IMAGE_UPLOAD_MB * 1024 * 1024,
    files: 4,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      cb(new AppError(`Unsupported image MIME type: ${file.mimetype}`, 415, "UNSUPPORTED_MEDIA_TYPE"));
      return;
    }
    cb(null, true);
  },
});
