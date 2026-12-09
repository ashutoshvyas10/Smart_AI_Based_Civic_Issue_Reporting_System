import mongoose, { Document, Schema, Types } from "mongoose";
import { COMPLAINT_STATUSES, ComplaintStatus } from "../constants/civic";
import { USER_ROLE_VALUES, UserRole } from "../constants/roles";

export interface IComplaintStatusHistory extends Document {
  _id: Types.ObjectId;
  complaintId: Types.ObjectId;
  fromStatus?: ComplaintStatus | null;
  toStatus: ComplaintStatus;
  changedBy: Types.ObjectId;
  actorRole: UserRole;
  remarks?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const statusHistorySchema = new Schema<IComplaintStatusHistory>(
  {
    complaintId: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    fromStatus: { type: String, enum: [...COMPLAINT_STATUSES, null], default: null },
    toStatus: { type: String, enum: COMPLAINT_STATUSES, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorRole: { type: String, enum: USER_ROLE_VALUES, required: true },
    remarks: { type: String, trim: true, maxlength: 1000 },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "complaint_status_history" }
);

statusHistorySchema.index({ complaintId: 1, createdAt: 1 });

export const ComplaintStatusHistoryModel = mongoose.model<IComplaintStatusHistory>(
  "ComplaintStatusHistory",
  statusHistorySchema
);
