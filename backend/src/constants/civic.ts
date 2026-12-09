export const ISSUE_CATEGORIES = [
  "Pothole",
  "Garbage",
  "Water Leakage",
  "Streetlight Damage",
] as const;

export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const PRIORITIES = ["Low", "Medium", "High"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const COMPLAINT_STATUSES = [
  "Submitted",
  "Under Review",
  "Assigned",
  "Acknowledged",
  "In Progress",
  "Resolved - Awaiting Verification",
  "Completed",
  "Rejected",
  "Reopened",
  "Duplicate",
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const ALLOWED_STATUS_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  Submitted: ["Under Review", "Assigned", "Duplicate", "Rejected"],
  "Under Review": ["Assigned", "Duplicate", "Rejected"],
  Assigned: ["Acknowledged", "In Progress", "Under Review", "Duplicate", "Rejected"],
  Acknowledged: ["In Progress", "Under Review", "Duplicate"],
  "In Progress": ["Resolved - Awaiting Verification", "Under Review"],
  "Resolved - Awaiting Verification": ["Completed", "In Progress", "Reopened"],
  Completed: ["Reopened"],
  Rejected: ["Under Review"],
  Reopened: ["Assigned", "In Progress", "Under Review"],
  Duplicate: ["Under Review"],
};

export const DEPARTMENT_OFFICER_ALLOWED_TRANSITIONS: ComplaintStatus[] = [
  "Acknowledged",
  "In Progress",
];

export const DEFAULT_DEPARTMENT_SEED = [
  {
    name: "Roads and Public Works Department",
    code: "ROADS_PWD",
    description: "Maintains roads, culverts, footpaths, and pothole repairs.",
    category: "Pothole" as IssueCategory,
    slaHours: 48,
    contactEmail: "roads.pwd@civic.gov.in",
  },
  {
    name: "Sanitation and Solid Waste Department",
    code: "SANITATION_SWM",
    description: "Manages municipal garbage collection, sweeping, and waste disposal.",
    category: "Garbage" as IssueCategory,
    slaHours: 24,
    contactEmail: "sanitation@civic.gov.in",
  },
  {
    name: "Water Supply Department",
    code: "WATER_SUPPLY",
    description: "Maintains drinking water pipelines, valves, and leakages.",
    category: "Water Leakage" as IssueCategory,
    slaHours: 24,
    contactEmail: "water.supply@civic.gov.in",
  },
  {
    name: "Electrical and Street Lighting Department",
    code: "ELECTRICAL_LIGHTS",
    description: "Maintains public street lighting poles, cables, and feeder panels.",
    category: "Streetlight Damage" as IssueCategory,
    slaHours: 36,
    contactEmail: "lighting@civic.gov.in",
  },
];
