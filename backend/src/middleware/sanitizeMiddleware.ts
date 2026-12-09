import { NextFunction, Request, Response } from "express";

function sanitizeRecord(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(sanitizeRecord);
  }
  if (obj !== null && typeof obj === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      if (key.startsWith("$") || key.includes(".")) {
        continue;
      }
      clean[key] = sanitizeRecord(val);
    }
    return clean;
  }
  return obj;
}

/**
 * Strips MongoDB operator keys (`$...` or dotted paths) from incoming payloads.
 */
export function nosqlSanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeRecord(req.body);
  }
  if (req.params && typeof req.params === "object") {
    req.params = sanitizeRecord(req.params) as Record<string, string>;
  }
  if (req.query && typeof req.query === "object") {
    for (const key of Object.keys(req.query)) {
      if (key.startsWith("$") || key.includes(".")) {
        delete (req.query as Record<string, unknown>)[key];
      }
    }
  }
  next();
}
