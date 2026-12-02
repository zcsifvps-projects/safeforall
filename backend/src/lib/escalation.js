import { prisma } from "../db.js";
import { alertStaff } from "./dispatch.js";

// Runs inside the backend process (single pm2 instance). Escalates cases nobody
// has picked up, and alerts staff again every time.
const STALE_MINUTES = Number(process.env.ESCALATION_MINUTES) || 5;

export async function runEscalationOnce() {
  const cutoff = new Date(Date.now() - STALE_MINUTES * 60 * 1000);
  const stale = await prisma.case.findMany({
    where: { status: { in: ["received", "dispatched"] }, created_date: { lt: cutoff }, acknowledged_at: null },
    take: 50,
  });
  for (const c of stale) {
    await prisma.case.update({ where: { id: c.id }, data: { status: "escalated", escalation_count: { increment: 1 } } });
    await prisma.caseUpdate.create({
      data: { case_id: c.id, update_type: "status_change", old_value: c.status, new_value: "escalated", note: `No one acknowledged within ${STALE_MINUTES} minutes`, updated_by_name: "system", created_by: "system" },
    }).catch(() => {});
    await alertStaff({
      title: "🔴 ESCALATED: unacknowledged case",
      body: `${c.case_id || c.id} has had no response for ${STALE_MINUTES}+ minutes.`,
      type: "system", relatedCaseId: c.id, urgent: true, sms: c.risk_level === "critical",
    });
  }
  return stale.length;
}

export function startEscalationLoop() {
  const t = setInterval(() => runEscalationOnce().catch((e) => console.error("[escalation]", e.message)), 60 * 1000);
  t.unref();
}
