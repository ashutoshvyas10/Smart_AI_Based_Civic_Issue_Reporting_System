import mongoose, { Document, Schema, Types } from "mongoose";

export interface INotification extends Document {
  _id: Types.ObjectId;
  recipientId: Types.ObjectId;
  complaintId?: Types.ObjectId | null;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt?: Date | null;
  channel: "in_app" | "email";
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    complaintId: { type: Schema.Types.ObjectId, ref: "Complaint", default: null },
    type: { type: String, required: true, trim: true, maxlength: 60 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    channel: { type: String, enum: ["in_app", "email"], default: "in_app" },
  },
  { timestamps: true, collection: "notifications" }
);

notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });

export const NotificationModel = mongoose.model<INotification>(
  "Notification",
  notificationSchema
);
