import mongoose, { Document, Schema, Types } from "mongoose";

export interface ICitizen extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  address?: string;
  ward?: string;
  city?: string;
  preferredLanguage: "en" | "hi" | "hinglish";
  totalComplaintsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const citizenSchema = new Schema<ICitizen>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    address: { type: String, trim: true, maxlength: 250 },
    ward: { type: String, trim: true, maxlength: 80 },
    city: { type: String, trim: true, maxlength: 80 },
    preferredLanguage: { type: String, enum: ["en", "hi", "hinglish"], default: "en" },
    totalComplaintsCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: "citizens" }
);

export const CitizenModel = mongoose.model<ICitizen>("Citizen", citizenSchema);
