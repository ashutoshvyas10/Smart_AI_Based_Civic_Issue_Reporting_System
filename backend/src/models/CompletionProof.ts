import mongoose, { Document, Schema, Types } from "mongoose";

export interface ICompletionProof extends Document {
  _id: Types.ObjectId;
  complaintId: Types.ObjectId;
  departmentId: Types.ObjectId;
  submittedBy: Types.ObjectId;
  description: string;
  images: Array<{
    publicId: string;
    secureUrl: string;
    originalName?: string;
  }>;
  verificationStatus: "Pending" | "Verified" | "Rejected";
  reviewedBy?: Types.ObjectId | null;
  rejectionReason?: string | null;
  submittedAt: Date;
  reviewedAt?: Date | null;
}

const completionProofSchema = new Schema<ICompletionProof>(
  {
    complaintId: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    images: {
      type: [
        {
          publicId: { type: String, required: true },
          secureUrl: { type: String, required: true },
          originalName: { type: String },
        },
      ],
      validate: {
        validator(imgs: unknown[]) {
          return Array.isArray(imgs) && imgs.length >= 1;
        },
        message: "At least one completion proof image is mandatory.",
      },
    },
    verificationStatus: {
      type: String,
      enum: ["Pending", "Verified", "Rejected"],
      default: "Pending",
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    rejectionReason: { type: String, trim: true, maxlength: 1000, default: null },
    submittedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "completion_proofs" }
);

completionProofSchema.index({ complaintId: 1, submittedAt: -1 });

export const CompletionProofModel = mongoose.model<ICompletionProof>(
  "CompletionProof",
  completionProofSchema
);
