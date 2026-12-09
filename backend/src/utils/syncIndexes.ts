import { connectDatabase, disconnectDatabase } from "../config/database";
import { env } from "../config/env";
import { AdminAccountModel } from "../models/AdminAccount";
import { AuditLogModel } from "../models/AuditLog";
import { CategoryRoutingModel } from "../models/CategoryRouting";
import { CitizenModel } from "../models/Citizen";
import { ComplaintModel } from "../models/Complaint";
import { ComplaintAssignmentModel } from "../models/ComplaintAssignment";
import { ComplaintStatusHistoryModel } from "../models/ComplaintStatusHistory";
import { CompletionProofModel } from "../models/CompletionProof";
import { DepartmentModel } from "../models/Department";
import { DepartmentOfficerModel } from "../models/DepartmentOfficer";
import { DuplicateComplaintGroupModel } from "../models/DuplicateComplaintGroup";
import { NotificationModel } from "../models/Notification";
import { UserModel } from "../models/User";
import { logger } from "./logger";

export async function syncAllDatabaseIndexes(): Promise<void> {
  const models = [
    UserModel,
    CitizenModel,
    DepartmentModel,
    DepartmentOfficerModel,
    AdminAccountModel,
    CategoryRoutingModel,
    ComplaintModel,
    ComplaintAssignmentModel,
    ComplaintStatusHistoryModel,
    CompletionProofModel,
    DuplicateComplaintGroupModel,
    NotificationModel,
    AuditLogModel,
  ];

  await Promise.all(models.map((m) => m.syncIndexes()));
  logger.info("Synchronized all MongoDB collection indexes", { collections: models.length });
}

if (require.main === module) {
  (async () => {
    await connectDatabase(env.MONGODB_URI);
    await syncAllDatabaseIndexes();
    await disconnectDatabase();
  })().catch((err) => {
    logger.error("Index synchronization failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
