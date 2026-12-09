export type UserRole = "citizen" | "department_officer" | "admin";

export type IssueCategory = "Pothole" | "Garbage" | "Water Leakage" | "Streetlight Damage";
export type Priority = "Low" | "Medium" | "High";

export type ComplaintStatus =
  | "Submitted"
  | "Under Review"
  | "Assigned"
  | "Acknowledged"
  | "In Progress"
  | "Resolved - Awaiting Verification"
  | "Completed"
  | "Rejected"
  | "Reopened"
  | "Duplicate";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId?: string;
  phone?: string;
  isActive?: boolean;
  lastLoginAt?: string;
  profile?: {
    address?: string;
    ward?: string;
    city?: string;
    preferredLanguage?: "en" | "hi" | "hinglish";
    totalComplaintsCount?: number;
    departmentId?: DepartmentSummary | string;
    designation?: string;
    employeeCode?: string;
  } | null;
}

export interface DepartmentSummary {
  _id: string;
  name: string;
  code: string;
  contactEmail?: string;
  slaHours?: number;
}

export interface AIPrediction {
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

export interface ComplaintImage {
  publicId: string;
  secureUrl: string;
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface Complaint {
  _id: string;
  trackingId: string;
  citizenId: string | { _id: string; name: string; email: string };
  title: string;
  description: string;
  category?: IssueCategory | null;
  priority: Priority;
  departmentId?: DepartmentSummary | string | null;
  assignedOfficerId?: { _id: string; name: string; email: string } | string | null;
  status: ComplaintStatus;
  images: ComplaintImage[];
  location: {
    type: "Point";
    coordinates: [number, number]; // [lng, lat]
    address: string;
    landmark?: string;
  };
  aiPrediction: AIPrediction;
  needsManualReview: boolean;
  isDuplicateLinked: boolean;
  reopenedCount: number;
  resolvedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StatusHistoryEntry {
  _id: string;
  complaintId: string | { _id: string; trackingId: string; title: string };
  fromStatus?: ComplaintStatus | null;
  toStatus: ComplaintStatus;
  changedBy: { _id: string; name: string; email: string; role: UserRole } | string;
  actorRole: UserRole;
  remarks?: string;
  createdAt: string;
}

export interface CompletionProof {
  _id: string;
  complaintId: string;
  submittedBy: { _id: string; name: string; email: string } | string;
  description: string;
  images: Array<{ publicId: string; secureUrl: string; originalName?: string }>;
  verificationStatus: "Pending" | "Verified" | "Rejected";
  reviewedBy?: { _id: string; name: string; email: string } | string | null;
  rejectionReason?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export interface DuplicateCandidate {
  complaintId: string;
  trackingId: string;
  title: string;
  status: string;
  category: string | null;
  geoDistanceMeters: number;
  timeDiffHours: number;
  textSimilarity: number;
  combinedScore: number;
}

export interface CitizenAnalytics {
  totalSubmitted: number;
  pendingComplaints: number;
  inProgressComplaints: number;
  completedComplaints: number;
  statusBreakdown: Record<string, number>;
  recentStatusHistory: StatusHistoryEntry[];
}

export interface DepartmentAnalytics {
  totalAssigned: number;
  pendingComplaints: number;
  inProgressComplaints: number;
  awaitingVerification: number;
  completedComplaints: number;
  rejectedProofsCount: number;
  resolutionStats: {
    averageResolutionHours: number | null;
    minResolutionHours: number | null;
    maxResolutionHours: number | null;
  };
  priorityDistribution: Array<{ priority: Priority; count: number }>;
  statusBreakdown: Record<string, number>;
}

export interface NotificationItem {
  _id: string;
  complaintId?: { _id: string; trackingId: string; title: string; status: string } | null;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminDepartmentStat {
  departmentId: string;
  departmentName: string;
  departmentCode: string;
  total: number;
  completed: number;
  awaitingVerification: number;
  inProgress: number;
  pending: number;
  avgResolutionHours: number | null;
}

export interface AdminAnalytics {
  totalComplaints: number;
  pendingComplaints: number;
  inProgressComplaints: number;
  awaitingVerificationComplaints: number;
  completedComplaints: number;
  rejectedCompletionProofs: number;
  averageResolutionHours: number | null;
  statusBreakdown: Record<string, number>;
  departmentStats: AdminDepartmentStat[];
  categoryDistribution: Array<{ category: string; count: number }>;
  priorityDistribution: Array<{ priority: Priority | string; count: number }>;
  monthlyTrends: Array<{ month: string; total: number; completed: number }>;
}

export interface AdminDepartment extends DepartmentSummary {
  description?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CategoryRoutingItem {
  _id: string;
  category: IssueCategory;
  departmentId: AdminDepartment | string;
  slaHours: number;
  isActive: boolean;
  updatedAt?: string;
}

export interface DepartmentOfficerRecord {
  _id: string;
  userId: {
    _id: string;
    name: string;
    email: string;
    role: UserRole;
    isActive: boolean;
  };
  departmentId: {
    _id: string;
    name: string;
    code: string;
    isActive: boolean;
  };
  designation?: string;
  employeeCode?: string;
  isAvailable: boolean;
  createdAt?: string;
}

export interface AdminCompletionProofItem {
  _id: string;
  complaintId: {
    _id: string;
    trackingId: string;
    title: string;
    description?: string;
    status: ComplaintStatus;
    priority: Priority;
    category?: IssueCategory | null;
    images?: ComplaintImage[];
    location?: {
      type: "Point";
      coordinates: [number, number];
      address: string;
    };
  };
  departmentId?: { _id: string; name: string; code: string } | null;
  submittedBy: { _id: string; name: string; email: string } | string;
  description: string;
  images: Array<{ publicId: string; secureUrl: string; originalName?: string }>;
  verificationStatus: "Pending" | "Verified" | "Rejected";
  reviewedBy?: { _id: string; name: string; email: string } | string | null;
  rejectionReason?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export interface DuplicateGroupComplaintSummary {
  _id: string;
  trackingId: string;
  title: string;
  description: string;
  category?: IssueCategory | null;
  priority: Priority;
  status: ComplaintStatus;
  createdAt: string;
  isDuplicateLinked?: boolean;
  linkedParentComplaintId?: string | null;
  citizenId?: { _id: string; name: string; email: string } | string;
  departmentId?: { _id: string; name: string; code: string } | string | null;
  images?: ComplaintImage[];
  location?: {
    type: "Point";
    coordinates: [number, number];
    address: string;
  };
}

export interface DuplicateComplaintGroup {
  _id: string;
  primaryComplaintId: DuplicateGroupComplaintSummary;
  memberComplaintIds: DuplicateGroupComplaintSummary[];
  signals: {
    textSimilarity: number;
    geoDistanceMeters: number;
    timeDiffHours: number;
    imagePhashDistance?: number | null;
    combinedScore: number;
  };
  status: "Flagged" | "Linked" | "Confirmed" | "Dismissed";
  reviewedBy?: { _id: string; name: string; email: string } | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogItem {
  _id: string;
  actorId?: { _id: string; name: string; email: string; role: UserRole } | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AdminCitizenRecord {
  _id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  profile?: {
    address?: string | null;
    ward?: string | null;
    city?: string | null;
    preferredLanguage?: "en" | "hi" | "hinglish";
    totalComplaintsCount?: number;
  } | null;
  complaintsCount: number;
}

export interface AdminCitizenDetailResponse {
  citizen: AdminCitizenRecord;
  complaints: Complaint[];
}
