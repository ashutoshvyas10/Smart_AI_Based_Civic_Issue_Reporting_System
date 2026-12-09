export const ROLES = {
  CITIZEN: "citizen",
  DEPARTMENT_OFFICER: "department_officer",
  ADMIN: "admin",
} as const;

export type UserRole = (typeof ROLES)[keyof typeof ROLES];
export const USER_ROLE_VALUES: UserRole[] = [
  ROLES.CITIZEN,
  ROLES.DEPARTMENT_OFFICER,
  ROLES.ADMIN,
];
