import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { ROLES, UserRole } from "../constants/roles";
import { userRepository } from "../repositories/userRepository";
import { ForbiddenError, UnauthorizedError } from "../utils/AppError";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  departmentId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface JwtAccessPayload {
  sub: string;
  role: UserRole;
  email: string;
  departmentId?: string;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedError("Missing or malformed Authorization header.");
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtAccessPayload;
    const user = await userRepository.findById(decoded.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedError("User account is inactive or no longer exists.");
    }

    let departmentId: string | undefined = decoded.departmentId;
    if (user.role === ROLES.DEPARTMENT_OFFICER) {
      const officer = await userRepository.findOfficerByUserId(user._id);
      if (officer?.departmentId) {
        const deptObj = officer.departmentId as { _id?: unknown; isActive?: boolean };
        if (typeof deptObj === "object" && deptObj.isActive === false) {
          throw new ForbiddenError("Your assigned department is currently inactive.");
        }
        departmentId =
          typeof deptObj === "object" && "_id" in deptObj
            ? String(deptObj._id)
            : String(officer.departmentId);
      }
    }

    req.user = {
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
      departmentId,
    };
    next();
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      next(err);
    } else {
      next(new UnauthorizedError("Invalid or expired access token."));
    }
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError(`Access restricted to roles: ${allowedRoles.join(", ")}`));
      return;
    }
    next();
  };
}

export function requireDepartmentOfficerContext(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    next(new UnauthorizedError());
    return;
  }
  if (req.user.role !== ROLES.DEPARTMENT_OFFICER || !req.user.departmentId) {
    next(new ForbiddenError("Valid department officer assignment is required."));
    return;
  }
  next();
}
