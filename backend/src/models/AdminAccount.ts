import mongoose, { Document, Schema, Types } from "mongoose";

export interface IAdminAccount extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  adminLevel: "super_admin" | "municipal_admin";
  managedCity?: string;
  permissions: string[];
  createdAt: Date;
  updatedAt: Date;
}

const adminAccountSchema = new Schema<IAdminAccount>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    adminLevel: {
      type: String,
      enum: ["super_admin", "municipal_admin"],
      default: "municipal_admin",
    },
    managedCity: { type: String, trim: true, maxlength: 100 },
    permissions: {
      type: [String],
      default: [
        "manage_departments",
        "manage_officers",
        "manage_routing",
        "reassign_complaints",
        "review_duplicates",
        "verify_completion_proofs",
      ],
    },
  },
  { timestamps: true, collection: "admin_accounts" }
);

export const AdminAccountModel = mongoose.model<IAdminAccount>(
  "AdminAccount",
  adminAccountSchema
);
