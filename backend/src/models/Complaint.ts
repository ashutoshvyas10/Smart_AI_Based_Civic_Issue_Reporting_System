import mongoose, { Document, Schema, Types } from "mongoose";
import {
  COMPLAINT_STATUSES,
  ComplaintStatus,
  ISSUE_CATEGORIES,
  IssueCategory,
  PRIORITIES,
  Priority,
} from "../constants/civic";

export interface IComplaintImage {
  publicId: string;
  secureUrl: string;
  phash?: string | null;
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface IAIPredictionRecord {
  imagePredictedCategory?: string | null;
  textPredictedCategory?: string | null;
  imageConfidence?: number | null;
  textConfidence?: number | null;
  imageProbabilities?: Record<string, number> | null;
  textCategoryProbabilities?: Record<string, number> | null;
  textPredictedPriority?: Priority | null;
  textPriorityConfidence?: number | null;
  agreementStatus?: "agreed" | "disagreed" | "text_only" | "unavailable";
  conflictStatus?: "none" | "category_disagreement" | "ml_unavailable";
  classificationVerified: boolean;
  manualReviewRequired: boolean;
  manualReviewReasons: string[];
  recommendedDepartment?: string | null;
  candidateDepartments?: Record<string, string> | null;
  finalCategory?: string | null;
  warningMessage?: string | null;
}

export interface IComplaint extends Document {
  _id: Types.ObjectId;
  trackingId: string;
  citizenId: Types.ObjectId;
  title: string;
  description: string;
  category?: IssueCategory | null;
  priority: Priority;
  departmentId?: Types.ObjectId | null;
  assignedOfficerId?: Types.ObjectId | null;
  status: ComplaintStatus;
  images: IComplaintImage[];
  location: {
    type: "Point";
    coordinates: [number, number]; // [longitude, latitude]
    address: string;
    landmark?: string;
  };
  aiPrediction: IAIPredictionRecord;
  needsManualReview: boolean;
  duplicateGroupId?: Types.ObjectId | null;
  linkedParentComplaintId?: Types.ObjectId | null;
  isDuplicateLinked: boolean;
  reopenedCount: number;
  resolvedAt?: Date | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const complaintSchema = new Schema<IComplaint>(
  {
    trackingId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    citizenId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 180 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    category: { type: String, enum: [...ISSUE_CATEGORIES, null], default: null },
    priority: { type: String, enum: PRIORITIES, default: "Medium", index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", default: null },
    assignedOfficerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: COMPLAINT_STATUSES, default: "Submitted", index: true },
    images: [
      {
        publicId: { type: String, required: true },
        secureUrl: { type: String, required: true },
        phash: { type: String, default: null },
        originalName: { type: String },
        mimeType: { type: String },
        sizeBytes: { type: Number },
      },
    ],
    location: {
      type: {
        type: String,
        enum: ["Point"],
        required: true,
        default: "Point",
      },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator(coords: number[]) {
            return (
              Array.isArray(coords) &&
              coords.length === 2 &&
              coords[0] >= -180 &&
              coords[0] <= 180 &&
              coords[1] >= -90 &&
              coords[1] <= 90
            );
          },
          message: "location.coordinates must be [longitude, latitude] within valid bounds.",
        },
      },
      address: { type: String, required: true, trim: true, maxlength: 400 },
      landmark: { type: String, trim: true, maxlength: 200 },
    },
    aiPrediction: {
      imagePredictedCategory: { type: String, default: null },
      textPredictedCategory: { type: String, default: null },
      imageConfidence: { type: Number, default: null },
      textConfidence: { type: Number, default: null },
      imageProbabilities: { type: Schema.Types.Mixed, default: null },
      textCategoryProbabilities: { type: Schema.Types.Mixed, default: null },
      textPredictedPriority: { type: String, enum: [...PRIORITIES, null], default: null },
      textPriorityConfidence: { type: Number, default: null },
      agreementStatus: {
        type: String,
        enum: ["agreed", "disagreed", "text_only", "unavailable"],
        default: "unavailable",
      },
      conflictStatus: {
        type: String,
        enum: ["none", "category_disagreement", "ml_unavailable"],
        default: "none",
      },
      classificationVerified: { type: Boolean, default: false },
      manualReviewRequired: { type: Boolean, default: true },
      manualReviewReasons: { type: [String], default: [] },
      recommendedDepartment: { type: String, default: null },
      candidateDepartments: { type: Schema.Types.Mixed, default: null },
      finalCategory: { type: String, default: null },
      warningMessage: { type: String, default: null },
    },
    needsManualReview: { type: Boolean, default: false, index: true },
    duplicateGroupId: { type: Schema.Types.ObjectId, ref: "DuplicateComplaintGroup", default: null },
    linkedParentComplaintId: { type: Schema.Types.ObjectId, ref: "Complaint", default: null },
    isDuplicateLinked: { type: Boolean, default: false },
    reopenedCount: { type: Number, default: 0, min: 0 },
    resolvedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "complaints" }
);

complaintSchema.index({ location: "2dsphere" });
complaintSchema.index({ departmentId: 1, status: 1, priority: 1 });
complaintSchema.index({ citizenId: 1, createdAt: -1 });
complaintSchema.index({ category: 1, createdAt: -1 });
complaintSchema.index({ status: 1, createdAt: -1 });

export const ComplaintModel = mongoose.model<IComplaint>("Complaint", complaintSchema);
