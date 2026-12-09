import mongoose, { Document, Schema, Types } from "mongoose";

export interface IComplaintAssignment extends Document {
  _id: Types.ObjectId;
  complaintId: Types.ObjectId;
  departmentId: Types.ObjectId;
  assignedOfficerId?: Types.ObjectId | null;
  assignedBy: Types.ObjectId;
  assignmentType: "auto_ai" | "manual_admin" | "reassignment";
  reason?: string;
  isActive: boolean;
  assignedAt: Date;
  unassignedAt?: Date | null;
}

const complaintAssignmentSchema = new Schema<IComplaintAssignment>(
  {
    complaintId: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    assignedOfficerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    assignmentType: {
      type: String,
      enum: ["auto_ai", "manual_admin", "reassignment"],
      required: true,
    },
    reason: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, default: true },
    assignedAt: { type: Date, default: Date.now },
    unassignedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "complaint_assignments" }
);

complaintAssignmentSchema.index({ complaintId: 1, isActive: 1 });
complaintAssignmentSchema.index({ departmentId: 1, isActive: 1 });

export const ComplaintAssignmentModel = mongoose.model<IComplaintAssignment>(
  "ComplaintAssignment",
  complaintAssignmentSchema
);
