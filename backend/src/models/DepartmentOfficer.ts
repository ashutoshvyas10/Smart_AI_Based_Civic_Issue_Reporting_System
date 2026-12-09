import mongoose, { Document, Schema, Types } from "mongoose";

export interface IDepartmentOfficer extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  departmentId: Types.ObjectId;
  designation: string;
  employeeCode?: string;
  isAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const departmentOfficerSchema = new Schema<IDepartmentOfficer>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true, index: true },
    designation: { type: String, trim: true, default: "Department Officer", maxlength: 100 },
    employeeCode: { type: String, trim: true, unique: true, sparse: true },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "department_officers" }
);

export const DepartmentOfficerModel = mongoose.model<IDepartmentOfficer>(
  "DepartmentOfficer",
  departmentOfficerSchema
);
