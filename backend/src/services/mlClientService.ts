import axios from "axios";
import FormData from "form-data";
import { env } from "../config/env";
import { Priority } from "../constants/civic";
import { IAIPredictionRecord } from "../models/Complaint";
import { logger } from "../utils/logger";

interface MLCombinedApiResponse {
  success: boolean;
  data: {
    image_predicted_category: string;
    text_predicted_category: string;
    image_confidence: number;
    text_confidence: number;
    image_probabilities: Record<string, number>;
    text_category_probabilities: Record<string, number>;
    text_predicted_priority: Priority;
    text_priority_confidence: number;
    recommended_department: string;
    candidate_departments: Record<string, string>;
    agreement_status: "agreed" | "disagreed";
    conflict_status: "none" | "category_disagreement";
    classification_verified: boolean;
    manual_review_required: boolean;
    manual_review_reasons: string[];
    final_category: string | null;
    warning_message: string | null;
  };
}

interface MLTextApiResponse {
  success: boolean;
  data: {
    predicted_category: string;
    predicted_priority: Priority;
    category_confidence: number;
    priority_confidence: number;
    category_probabilities: Record<string, number>;
    recommended_department: string;
    low_confidence_warning: boolean;
    manual_review_required: boolean;
    warning_message: string | null;
  };
}

function buildUnavailableFallback(reason: string): IAIPredictionRecord {
  return {
    imagePredictedCategory: null,
    textPredictedCategory: null,
    imageConfidence: null,
    textConfidence: null,
    imageProbabilities: null,
    textCategoryProbabilities: null,
    textPredictedPriority: "Medium",
    textPriorityConfidence: null,
    agreementStatus: "unavailable",
    conflictStatus: "ml_unavailable",
    classificationVerified: false,
    manualReviewRequired: true,
    manualReviewReasons: ["ml_service_unavailable"],
    recommendedDepartment: "Manual Review Required",
    candidateDepartments: null,
    finalCategory: null,
    warningMessage: `ML service unavailable (${reason}); queued for manual review.`,
  };
}

export const mlClientService = {
  async predictCombined(complaintText: string, file: Express.Multer.File): Promise<IAIPredictionRecord> {
    try {
      const form = new FormData();
      form.append("complaint_text", complaintText);
      form.append("file", file.buffer, {
        filename: file.originalname || "issue.jpg",
        contentType: file.mimetype || "image/jpeg",
      });

      const res = await axios.post<MLCombinedApiResponse>(
        `${env.ML_SERVICE_URL}/api/v1/predict/combined`,
        form,
        {
          headers: form.getHeaders(),
          timeout: env.ML_SERVICE_TIMEOUT_MS,
        }
      );

      const d = res.data.data;
      return {
        imagePredictedCategory: d.image_predicted_category,
        textPredictedCategory: d.text_predicted_category,
        imageConfidence: d.image_confidence,
        textConfidence: d.text_confidence,
        imageProbabilities: d.image_probabilities,
        textCategoryProbabilities: d.text_category_probabilities,
        textPredictedPriority: d.text_predicted_priority,
        textPriorityConfidence: d.text_priority_confidence,
        agreementStatus: d.agreement_status,
        conflictStatus: d.conflict_status,
        classificationVerified: d.classification_verified,
        manualReviewRequired: d.manual_review_required,
        manualReviewReasons: d.manual_review_reasons,
        recommendedDepartment: d.recommended_department,
        candidateDepartments: d.candidate_departments,
        finalCategory: d.final_category,
        warningMessage: d.warning_message,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown ML service error";
      logger.warn("Combined ML prediction failed; flagging for manual review", { error: message });
      return buildUnavailableFallback(message);
    }
  },

  async predictTextOnly(complaintText: string): Promise<IAIPredictionRecord> {
    try {
      const res = await axios.post<MLTextApiResponse>(
        `${env.ML_SERVICE_URL}/api/v1/predict/text`,
        { complaint_text: complaintText },
        { timeout: env.ML_SERVICE_TIMEOUT_MS }
      );
      const d = res.data.data;
      const verified = !d.manual_review_required;
      return {
        imagePredictedCategory: null,
        textPredictedCategory: d.predicted_category,
        imageConfidence: null,
        textConfidence: d.category_confidence,
        imageProbabilities: null,
        textCategoryProbabilities: d.category_probabilities,
        textPredictedPriority: d.predicted_priority,
        textPriorityConfidence: d.priority_confidence,
        agreementStatus: "text_only",
        conflictStatus: "none",
        classificationVerified: verified,
        manualReviewRequired: d.manual_review_required,
        manualReviewReasons: d.manual_review_required ? ["low_text_confidence"] : [],
        recommendedDepartment: verified ? d.recommended_department : "Manual Review Required",
        candidateDepartments: { from_text: d.recommended_department },
        finalCategory: verified ? d.predicted_category : null,
        warningMessage: d.warning_message,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown ML service error";
      logger.warn("Text ML prediction failed; flagging for manual review", { error: message });
      return buildUnavailableFallback(message);
    }
  },
};
