import { FilterQuery, Types } from "mongoose";
import { AdminAccountModel, IAdminAccount } from "../models/AdminAccount";
import { CitizenModel, ICitizen } from "../models/Citizen";
import { ComplaintModel } from "../models/Complaint";
import { DepartmentOfficerModel, IDepartmentOfficer } from "../models/DepartmentOfficer";
import { IUser, UserModel } from "../models/User";
import { ROLES, UserRole } from "../constants/roles";

export const userRepository = {
  async findByEmailWithSecrets(email: string): Promise<IUser | null> {
    return UserModel.findOne({ email: email.toLowerCase() }).select("+passwordHash +refreshTokenHash");
  },

  async findById(id: string | Types.ObjectId): Promise<IUser | null> {
    return UserModel.findById(id);
  },

  async findByIdWithRefreshToken(id: string | Types.ObjectId): Promise<IUser | null> {
    return UserModel.findById(id).select("+refreshTokenHash");
  },

  async createUser(data: {
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    phone?: string;
  }): Promise<IUser> {
    return UserModel.create(data);
  },

  async updateRefreshAndLogin(userId: Types.ObjectId, refreshTokenHash: string | null): Promise<void> {
    await UserModel.findByIdAndUpdate(userId, {
      refreshTokenHash,
      lastLoginAt: new Date(),
    });
  },

  async clearRefreshToken(userId: string | Types.ObjectId): Promise<void> {
    await UserModel.findByIdAndUpdate(userId, { refreshTokenHash: null });
  },

  async createCitizenProfile(data: {
    userId: Types.ObjectId;
    address?: string;
    ward?: string;
    city?: string;
    preferredLanguage?: "en" | "hi" | "hinglish";
  }): Promise<ICitizen> {
    return CitizenModel.create(data);
  },

  async findCitizenByUserId(userId: string | Types.ObjectId): Promise<ICitizen | null> {
    return CitizenModel.findOne({ userId });
  },

  async incrementCitizenComplaintCount(userId: Types.ObjectId): Promise<void> {
    await CitizenModel.findOneAndUpdate({ userId }, { $inc: { totalComplaintsCount: 1 } });
  },

  async createOfficerProfile(data: {
    userId: Types.ObjectId;
    departmentId: Types.ObjectId;
    designation?: string;
    employeeCode?: string;
  }): Promise<IDepartmentOfficer> {
    return DepartmentOfficerModel.create(data);
  },

  async findOfficerByUserId(userId: string | Types.ObjectId): Promise<IDepartmentOfficer | null> {
    return DepartmentOfficerModel.findOne({ userId }).populate("departmentId");
  },

  async findOfficersByDepartment(departmentId: Types.ObjectId): Promise<IDepartmentOfficer[]> {
    return DepartmentOfficerModel.find({ departmentId, isAvailable: true });
  },

  async listAllOfficers(): Promise<IDepartmentOfficer[]> {
    return DepartmentOfficerModel.find()
      .populate("userId", "name email role isActive lastLoginAt")
      .populate("departmentId", "name code isActive")
      .sort({ createdAt: -1 });
  },

  async findOfficerById(officerId: string | Types.ObjectId): Promise<IDepartmentOfficer | null> {
    return DepartmentOfficerModel.findById(officerId);
  },

  async updateOfficer(
    officerId: string | Types.ObjectId,
    patch: Partial<{ departmentId: Types.ObjectId; designation: string; isAvailable: boolean }>
  ): Promise<IDepartmentOfficer | null> {
    return DepartmentOfficerModel.findByIdAndUpdate(officerId, patch, { new: true, runValidators: true })
      .populate("userId", "name email role isActive")
      .populate("departmentId", "name code isActive");
  },

  async setUserActive(userId: string | Types.ObjectId, isActive: boolean): Promise<IUser | null> {
    const update: { isActive: boolean; refreshTokenHash?: null } = { isActive };
    if (!isActive) {
      update.refreshTokenHash = null;
    }
    return UserModel.findByIdAndUpdate(userId, update, { new: true }).select(
      "-passwordHash -refreshTokenHash"
    );
  },

  async listCitizensPaginated(query: {
    search?: string;
    isActive?: boolean;
    page?: number;
    limit?: number;
  }) {
    const filter: FilterQuery<IUser> = { role: ROLES.CITIZEN };
    if (typeof query.isActive === "boolean") {
      filter.isActive = query.isActive;
    }

    if (query.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      const matchingProfiles = await CitizenModel.find({
        $or: [{ address: regex }, { ward: regex }, { city: regex }],
      }).select("userId");
      const matchedUserIds = matchingProfiles.map((p) => p.userId);

      filter.$or = [
        { name: regex },
        { email: regex },
        { phone: regex },
        ...(matchedUserIds.length > 0 ? [{ _id: { $in: matchedUserIds } }] : []),
      ];
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 15));
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
      UserModel.find(filter)
        .select("-passwordHash -refreshTokenHash")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      UserModel.countDocuments(filter),
    ]);

    const userIds = users.map((u) => u._id);
    const [profiles, complaintCounts] = await Promise.all([
      CitizenModel.find({ userId: { $in: userIds } }),
      ComplaintModel.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { citizenId: { $in: userIds } } },
        { $group: { _id: "$citizenId", count: { $sum: 1 } } },
      ]),
    ]);

    const profileByUserId = new Map(profiles.map((p) => [String(p.userId), p]));
    const countByUserId = new Map(complaintCounts.map((c) => [String(c._id), c.count]));

    const items = users.map((u) => {
      const prof = profileByUserId.get(String(u._id));
      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        phone: u.phone || null,
        role: u.role,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt || null,
        createdAt: u.createdAt,
        profile: prof
          ? {
              address: prof.address || null,
              ward: prof.ward || null,
              city: prof.city || null,
              preferredLanguage: prof.preferredLanguage,
            }
          : null,
        complaintsCount: countByUserId.get(String(u._id)) ?? prof?.totalComplaintsCount ?? 0,
      };
    });

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  },

  async findCitizenDetailByUserId(userId: string | Types.ObjectId) {
    const user = await UserModel.findOne({ _id: userId, role: ROLES.CITIZEN }).select(
      "-passwordHash -refreshTokenHash"
    );
    if (!user) return null;

    const [profile, complaints] = await Promise.all([
      CitizenModel.findOne({ userId: user._id }),
      ComplaintModel.find({ citizenId: user._id })
        .populate("departmentId", "name code")
        .sort({ createdAt: -1 })
        .limit(50),
    ]);

    return {
      citizen: {
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || null,
        role: user.role,
        isActive: user.isActive,
        lastLoginAt: user.lastLoginAt || null,
        createdAt: user.createdAt,
        profile: profile
          ? {
              address: profile.address || null,
              ward: profile.ward || null,
              city: profile.city || null,
              preferredLanguage: profile.preferredLanguage,
              totalComplaintsCount: profile.totalComplaintsCount,
            }
          : null,
        complaintsCount: complaints.length,
      },
      complaints,
    };
  },

  async createAdminProfile(data: {
    userId: Types.ObjectId;
    adminLevel?: "super_admin" | "municipal_admin";
    managedCity?: string;
  }): Promise<IAdminAccount> {
    return AdminAccountModel.create(data);
  },

  async findAdminByUserId(userId: string | Types.ObjectId): Promise<IAdminAccount | null> {
    return AdminAccountModel.findOne({ userId });
  },

  async findActiveAdmins(): Promise<IUser[]> {
    return UserModel.find({ role: ROLES.ADMIN, isActive: true });
  },
};
