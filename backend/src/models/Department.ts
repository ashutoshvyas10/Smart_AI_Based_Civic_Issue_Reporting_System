import mongoose, { Document, Schema, Types } from "mongoose";

export interface IDepartment extends Document {
  _id: Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  contactEmail?: string;
  slaHours: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const departmentSchema = new Schema<IDepartment>(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, maxlength: 500 },
    contactEmail: { type: String, trim: true, lowercase: true },
    slaHours: { type: Number, default: 48, min: 1, max: 720 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: "departments" }
);

export const DepartmentModel = mongoose.model<IDepartment>("Department", departmentSchema);
