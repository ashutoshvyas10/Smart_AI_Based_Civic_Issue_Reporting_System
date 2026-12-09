import mongoose, { Document, Schema, Types } from "mongoose";
import { USER_ROLE_VALUES, UserRole } from "../constants/roles";

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  phone?: string;
  avatar?: {
    publicId?: string;
    secureUrl?: string;
  };
  isActive: boolean;
  refreshTokenHash?: string | null;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLE_VALUES, required: true, index: true },
    phone: { type: String, trim: true, maxlength: 20 },
    avatar: {
      publicId: { type: String },
      secureUrl: { type: String },
    },
    isActive: { type: Boolean, default: true, index: true },
    refreshTokenHash: { type: String, default: null, select: false },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, collection: "users" }
);

export const UserModel = mongoose.model<IUser>("User", userSchema);
