import mongoose, { Document, Schema, Types } from "mongoose";
import { ISSUE_CATEGORIES, IssueCategory } from "../constants/civic";

export interface ICategoryRouting extends Document {
  _id: Types.ObjectId;
  category: IssueCategory;
  departmentId: Types.ObjectId;
  slaHours: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const categoryRoutingSchema = new Schema<ICategoryRouting>(
  {
    category: { type: String, enum: ISSUE_CATEGORIES, required: true, unique: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true, index: true },
    slaHours: { type: Number, default: 48, min: 1, max: 720 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "category_routings" }
);

export const CategoryRoutingModel = mongoose.model<ICategoryRouting>(
  "CategoryRouting",
  categoryRoutingSchema
);
