import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { ROLES, UserRole } from "../constants/roles";
import { userRepository } from "../repositories/userRepository";
import { workflowRepository } from "../repositories/workflowRepository";
import { ConflictError, UnauthorizedError } from "../utils/AppError";

const BCRYPT_ROUNDS = 12;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function issueTokens(payload: { sub: string; email: string; role: UserRole; departmentId?: string }) {
  const accessToken = jwt.sign({ ...payload, jti: crypto.randomUUID() }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  });
  const refreshToken = jwt.sign(
    { sub: payload.sub, type: "refresh", jti: crypto.randomUUID() },
    env.JWT_REFRESH_SECRET,
    {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
    }
  );
  return { accessToken, refreshToken };
}

export const authService = {
  async registerCitizen(
    input: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      address?: string;
      ward?: string;
      city?: string;
      preferredLanguage?: "en" | "hi" | "hinglish";
    },
    ipAddress?: string
  ) {
    const existing = await userRepository.findByEmailWithSecrets(input.email);
    if (existing) {
      throw new ConflictError("An account with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await userRepository.createUser({
      name: input.name,
      email: input.email,
      passwordHash,
      role: ROLES.CITIZEN,
      phone: input.phone,
    });

    const citizen = await userRepository.createCitizenProfile({
      userId: user._id,
      address: input.address,
      ward: input.ward,
      city: input.city,
      preferredLanguage: input.preferredLanguage ?? "en",
    });

    const tokens = issueTokens({
      sub: String(user._id),
      email: user.email,
      role: user.role,
    });
    await userRepository.updateRefreshAndLogin(user._id, hashToken(tokens.refreshToken));

    await workflowRepository.addAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "CITIZEN_REGISTERED",
      resourceType: "User",
      resourceId: String(user._id),
      ipAddress,
    });

    return {
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        citizenProfile: citizen,
      },
      ...tokens,
    };
  },

  async login(input: { email: string; password: string }, ipAddress?: string) {
    const user = await userRepository.findByEmailWithSecrets(input.email);
    if (!user) {
      throw new UnauthorizedError("Invalid email or password.");
    }
    if (!user.isActive) {
      throw new UnauthorizedError("Account is deactivated. Contact an administrator.");
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError("Invalid email or password.");
    }

    let departmentId: string | undefined;
    if (user.role === ROLES.DEPARTMENT_OFFICER) {
      const officer = await userRepository.findOfficerByUserId(user._id);
      if (officer?.departmentId) {
        departmentId =
          typeof officer.departmentId === "object" && "_id" in officer.departmentId
            ? String(officer.departmentId._id)
            : String(officer.departmentId);
      }
    }

    const tokens = issueTokens({
      sub: String(user._id),
      email: user.email,
      role: user.role,
      departmentId,
    });
    await userRepository.updateRefreshAndLogin(user._id, hashToken(tokens.refreshToken));

    await workflowRepository.addAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "USER_LOGIN",
      resourceType: "User",
      resourceId: String(user._id),
      ipAddress,
    });

    return {
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        departmentId,
      },
      ...tokens,
    };
  },

  async refresh(refreshToken: string) {
    let decoded: { sub: string; type?: string };
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { sub: string; type?: string };
    } catch {
      throw new UnauthorizedError("Invalid or expired refresh token.");
    }

    if (decoded.type !== "refresh") {
      throw new UnauthorizedError("Token is not a valid refresh token.");
    }

    const user = await userRepository.findByIdWithRefreshToken(decoded.sub);
    if (!user || !user.isActive || !user.refreshTokenHash) {
      throw new UnauthorizedError("Refresh session is invalid.");
    }

    if (user.refreshTokenHash !== hashToken(refreshToken)) {
      throw new UnauthorizedError("Refresh token mismatch or revoked.");
    }

    let departmentId: string | undefined;
    if (user.role === ROLES.DEPARTMENT_OFFICER) {
      const officer = await userRepository.findOfficerByUserId(user._id);
      if (officer?.departmentId) {
        departmentId =
          typeof officer.departmentId === "object" && "_id" in officer.departmentId
            ? String(officer.departmentId._id)
            : String(officer.departmentId);
      }
    }

    const tokens = issueTokens({
      sub: String(user._id),
      email: user.email,
      role: user.role,
      departmentId,
    });
    await userRepository.updateRefreshAndLogin(user._id, hashToken(tokens.refreshToken));
    return tokens;
  },

  async logout(userId: string, ipAddress?: string) {
    await userRepository.clearRefreshToken(userId);
    await workflowRepository.addAuditLog({
      actorId: userId as unknown as import("mongoose").Types.ObjectId,
      action: "USER_LOGOUT",
      resourceType: "User",
      resourceId: userId,
      ipAddress,
    });
  },

  async getProfile(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedError("User not found.");
    }

    let profile: unknown = null;
    if (user.role === ROLES.CITIZEN) {
      profile = await userRepository.findCitizenByUserId(user._id);
    } else if (user.role === ROLES.DEPARTMENT_OFFICER) {
      profile = await userRepository.findOfficerByUserId(user._id);
    } else if (user.role === ROLES.ADMIN) {
      profile = await userRepository.findAdminByUserId(user._id);
    }

    return {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      profile,
    };
  },
};
