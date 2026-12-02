// Run once after the update:  node scripts/relink-evidence.js
// Files uploaded before the security update have no owner record, so survivors cannot open their own old photos.
// This script writes the owner for every evidence file from the database.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const dir = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"));
let linked = 0, missing = 0;

for (const ev of await prisma.evidenceVault.findMany({ select: { file_url: true, created_by: true } })) {
  const name = path.basename(String(ev.file_url || ""));
  const meta = path.join(dir, `${name}.meta.json`);
  if (!name || !fs.existsSync(path.join(dir, name))) { missing++; continue; }
  if (fs.existsSync(meta)) continue;
  fs.writeFileSync(meta, JSON.stringify({ owner: ev.created_by, at: new Date().toISOString(), relinked: true }));
  linked++;
}
console.log(`Linked ${linked} file(s) to their owners. ${missing} database row(s) point to files that are not on disk.`);
await prisma.$disconnect();
