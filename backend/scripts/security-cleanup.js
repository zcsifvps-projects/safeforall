// Run once after deploying the security update:  node scripts/security-cleanup.js
// - lists every admin/responder so you can confirm each one is legitimate
// - shows anyone who became staff recently (possible abuse of the old access-code hole)
// - revokes every login session so everybody must sign in again
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "responder"] } }, orderBy: { created_date: "asc" } });
console.log("\nStaff accounts — verify every one is expected:");
for (const u of staff) console.log(`  ${u.role.padEnd(9)} ${u.email}  created ${u.created_date.toISOString().slice(0, 10)}  created_by=${u.created_by}`);

const codes = await prisma.accessCode.updateMany({ where: { OR: [{ role: "admin" }, { code: { in: ["ADMIN-2024", "RESPONDER-2024"] } }] }, data: { is_active: false } });
console.log(`\nDeactivated ${codes.count} risky access code(s).`);

const sessions = await prisma.user.updateMany({ data: { token_version: { increment: 1 } } });
console.log(`Signed out ${sessions.count} users (they must log in again).`);
console.log("\nNOW ROTATE: JWT_SECRET, Brevo SMTP key, SMS token, database password.");
await prisma.$disconnect();
