import bcrypt from "bcryptjs";
import { connectDatabase, disconnectDatabase } from "../config/database";
import { env } from "../config/env";
import { ROLES } from "../constants/roles";
import { AdminAccountModel } from "../models/AdminAccount";
import { UserModel } from "../models/User";
import { adminService } from "../services/adminService";

async function seed() {
  await connectDatabase(env.MONGODB_URI);
  await adminService.ensureDefaultDepartmentsAndRoutings();

  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const existing = await UserModel.findOne({ email: adminEmail.toLowerCase() });
    if (!existing) {
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      const user = await UserModel.create({
        name: "Municipal Administrator",
        email: adminEmail.toLowerCase(),
        passwordHash,
        role: ROLES.ADMIN,
      });
      await AdminAccountModel.create({
        userId: user._id,
        adminLevel: "super_admin",
        managedCity: "Default Municipality",
      });
      console.log(`Seeded admin account: ${adminEmail}`);
    }
  } else {
    console.log("Skipped admin user seed (set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to seed).");
  }

  await disconnectDatabase();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
