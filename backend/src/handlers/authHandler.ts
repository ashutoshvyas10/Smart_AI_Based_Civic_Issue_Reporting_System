import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { authService } from "../services/authService";
import { UnauthorizedError } from "../utils/AppError";
import { sendSuccess } from "../utils/apiResponse";

function setRefreshCookie(res: Response, refreshToken: string): void {
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/api/v1/auth",
  });
}

export const authHandler = {
  async registerCitizen(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.registerCitizen(req.body, req.ip);
      setRefreshCookie(res, result.refreshToken);
      sendSuccess(res, result, "Citizen registered successfully.", 201);
    } catch (err) {
      next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.login(req.body, req.ip);
      setRefreshCookie(res, result.refreshToken);
      sendSuccess(res, result, "Login successful.", 200);
    } catch (err) {
      next(err);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = req.cookies?.refreshToken || req.body?.refreshToken;
      if (!token) {
        throw new UnauthorizedError("Refresh token is required.");
      }
      const tokens = await authService.refresh(token);
      setRefreshCookie(res, tokens.refreshToken);
      sendSuccess(res, tokens, "Token refreshed successfully.", 200);
    } catch (err) {
      next(err);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      await authService.logout(req.user.id, req.ip);
      res.clearCookie("refreshToken", { path: "/api/v1/auth" });
      sendSuccess(res, null, "Logged out successfully.", 200);
    } catch (err) {
      next(err);
    }
  },

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const profile = await authService.getProfile(req.user.id);
      sendSuccess(res, profile, "Profile fetched successfully.", 200);
    } catch (err) {
      next(err);
    }
  },
};
