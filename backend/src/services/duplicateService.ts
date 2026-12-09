import { Types } from "mongoose";
import { env } from "../config/env";
import { IComplaint } from "../models/Complaint";
import { complaintRepository } from "../repositories/complaintRepository";
import { workflowRepository } from "../repositories/workflowRepository";
import { hammingDistanceHex } from "../utils/phash";
import { computeTextSimilarity, haversineMeters } from "../utils/textSimilarity";

export interface DuplicateCandidateSummary {
  complaintId: string;
  trackingId: string;
  title: string;
  status: string;
  category: string | null;
  geoDistanceMeters: number;
  timeDiffHours: number;
  textSimilarity: number;
  imagePhashDistance: number | null;
  combinedScore: number;
}

export const duplicateService = {
  async findDuplicateCandidates(params: {
    complaintText: string;
    longitude: number;
    latitude: number;
    category?: string | null;
    imagePhash?: string | null;
    excludeId?: Types.ObjectId;
  }): Promise<DuplicateCandidateSummary[]> {
    const sinceDate = new Date(Date.now() - env.DUPLICATE_TIME_WINDOW_HOURS * 3600 * 1000);
    const nearby = await complaintRepository.findNearbyRecentCandidates({
      longitude: params.longitude,
      latitude: params.latitude,
      maxDistanceMeters: env.DUPLICATE_GEO_RADIUS_METERS,
      sinceDate,
      category: params.category || undefined,
      excludeId: params.excludeId,
    });

    const candidates: DuplicateCandidateSummary[] = [];
    const nowMs = Date.now();

    for (const existing of nearby) {
      const [eLng, eLat] = existing.location.coordinates;
      const geoDistanceMeters = Number(
        haversineMeters(params.latitude, params.longitude, eLat, eLng).toFixed(2)
      );
      const timeDiffHours = Number(
        ((nowMs - existing.createdAt.getTime()) / (1000 * 3600)).toFixed(2)
      );
      const textSimilarity = computeTextSimilarity(
        params.complaintText,
        `${existing.title} ${existing.description}`
      );

      const existingPhash = existing.images?.[0]?.phash ?? null;
      const imagePhashDistance = hammingDistanceHex(params.imagePhash, existingPhash);

      const geoScore = Math.max(0, 1 - geoDistanceMeters / env.DUPLICATE_GEO_RADIUS_METERS);
      const timeScore = Math.max(0, 1 - timeDiffHours / env.DUPLICATE_TIME_WINDOW_HOURS);

      let combinedScore: number;
      if (imagePhashDistance !== null) {
        const imageScore = Math.max(0, 1 - imagePhashDistance / 32);
        combinedScore =
          0.45 * textSimilarity + 0.30 * geoScore + 0.15 * timeScore + 0.10 * imageScore;
      } else {
        combinedScore = 0.50 * textSimilarity + 0.35 * geoScore + 0.15 * timeScore;
      }
      combinedScore = Number(combinedScore.toFixed(4));

      if (combinedScore >= env.DUPLICATE_SIMILARITY_THRESHOLD) {
        candidates.push({
          complaintId: String(existing._id),
          trackingId: existing.trackingId,
          title: existing.title,
          status: existing.status,
          category: existing.category ?? null,
          geoDistanceMeters,
          timeDiffHours,
          textSimilarity,
          imagePhashDistance,
          combinedScore,
        });
      }
    }

    return candidates.sort((a, b) => b.combinedScore - a.combinedScore);
  },

  async recordDuplicateAssociation(params: {
    newComplaint: IComplaint;
    candidates: DuplicateCandidateSummary[];
    linkToDuplicateId?: string;
  }) {
    if (params.linkToDuplicateId) {
      const parent = await complaintRepository.findById(params.linkToDuplicateId);
      if (parent) {
        const group = await workflowRepository.createOrAppendDuplicateGroup({
          primaryComplaintId: parent._id,
          newComplaintId: params.newComplaint._id,
          signals: {
            textSimilarity: params.candidates[0]?.textSimilarity ?? 1,
            geoDistanceMeters: params.candidates[0]?.geoDistanceMeters ?? 0,
            timeDiffHours: params.candidates[0]?.timeDiffHours ?? 0,
            imagePhashDistance: params.candidates[0]?.imagePhashDistance ?? null,
            combinedScore: params.candidates[0]?.combinedScore ?? 1,
          },
          status: "Linked",
        });

        await complaintRepository.updateById(params.newComplaint._id, {
          duplicateGroupId: group._id,
          linkedParentComplaintId: parent._id,
          isDuplicateLinked: true,
        });
        return { linked: true, groupId: String(group._id) };
      }
    }

    if (params.candidates.length > 0) {
      const top = params.candidates[0];
      const group = await workflowRepository.createOrAppendDuplicateGroup({
        primaryComplaintId: new Types.ObjectId(top.complaintId),
        newComplaintId: params.newComplaint._id,
        signals: {
          textSimilarity: top.textSimilarity,
          geoDistanceMeters: top.geoDistanceMeters,
          timeDiffHours: top.timeDiffHours,
          imagePhashDistance: top.imagePhashDistance,
          combinedScore: top.combinedScore,
        },
        status: "Flagged",
      });

      await complaintRepository.updateById(params.newComplaint._id, {
        duplicateGroupId: group._id,
      });
      return { linked: false, groupId: String(group._id) };
    }

    return null;
  },
};
