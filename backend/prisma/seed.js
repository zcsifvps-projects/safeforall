import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@beka.local").toLowerCase();
  let adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (process.env.NODE_ENV === "production" && (!adminPassword || adminPassword.length < 12 || adminPassword === "ChangeMe123!")) {
    console.error("Refusing to seed in production without a strong SEED_ADMIN_PASSWORD (12+ chars, not the default).");
    process.exit(1);
  }
  adminPassword = adminPassword || "ChangeMe123!";

  // The first account is the super admin. It creates departments and the administrators who run them.
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: { role: "super_admin" },
    create: { email: adminEmail, password_hash: await bcrypt.hash(adminPassword, 12), role: "super_admin", full_name: "BEKA Super Admin", email_verified: true, created_by: "seed" },
  });
  console.log(`Seeded super admin: ${adminEmail}`);

  // Starting departments. A super admin can rename, add or switch them off in the console.
  const departments = [
    { code: "VSU", name: "Victim Support Unit", description: "Gender-based violence response desk.", handles: ["physical_violence", "sexual_violence", "sexual_harassment", "emotional_abuse", "stalking", "trafficking", "forced_marriage", "other"] },
    { code: "CYBER", name: "Cyber Crimes Unit", description: "Online harassment, threats and image-based abuse.", handles: ["online_abuse"] },
    { code: "CHILD", name: "Child Protection Unit", description: "Abuse of, and online harm to, children.", handles: ["child_abuse"] },
  ];
  for (const d of departments) {
    await prisma.department.upsert({ where: { code: d.code }, update: {}, create: { ...d, created_by: "seed" } });
  }
  console.log(`Departments ready: ${departments.map((d) => d.code).join(", ")}`);

  // No responder access code is created. Responders are invited by their department administrator.
}

main().finally(() => prisma.$disconnect());
