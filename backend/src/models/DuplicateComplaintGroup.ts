import mongoose, { Document, Schema, Types } from "mongoose";

export interface IDuplicateComplaintGroup extends Document {
  _id: Types.ObjectId;
  primaryComplaintId: Types.ObjectId;
  memberComplaintIds: Types.ObjectId[];
  signals: {
    textSimilarity: number;
    geoDistanceMeters: number;
    timeDiffHours: number;
    imagePhashDistance?: number | null;
    combinedScore: number;
  };
  status: "Flagged" | "Linked" | "Confirmed" | "Dismissed";
  reviewedBy?: Types.ObjectId | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const duplicateGroupSchema = new Schema<IDuplicateComplaintGroup>(
  {
    primaryComplaintId: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    memberComplaintIds: [{ type: Schema.Types.ObjectId, ref: "Complaint", required: true }],
    signals: {
      textSimilarity: { type: Number, required: true },
      geoDistanceMeters: { type: Number, required: true },
      timeDiffHours: { type: Number, required: true },
      imagePhashDistance: { type: Number, default: null },
      combinedScore: { type: Number, required: true },
    },
    status: {
      type: String,
      enum: ["Flagged", "Linked", "Confirmed", "Dismissed"],
      default: "Flagged",
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    notes: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true, collection: "duplicate_complaint_groups" }
);

duplicateGroupSchema.index({ primaryComplaintId: 1 });
duplicateGroupSchema.index({ memberComplaintIds: 1 });

export const DuplicateComplaintGroupModel = mongoose.model<IDuplicateComplaintGroup>(
  "DuplicateComplaintGroup",
  duplicateGroupSchema
);
