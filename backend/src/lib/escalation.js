import { prisma } from "../db.js";
import { alertStaff } from "./dispatch.js";
import { CLAIM_MINUTES, MAX_LEVEL, dueForEscalation, markMissed } from "./accountability.js";

// Runs inside the backend process (single pm2 instance), once a minute.
//
// Emergency alerts: every CLAIM_MINUTES nobody has claimed one, it escalates a level (see
// lib/accountability.js): department again, then administrators by SMS, then super admins by SMS.
// Each time, on-duty staff who were alerted and let the deadline pass are marked "missed".
//
// Ordinary reports: escalated once if nobody acknowledges them, with all staff alerted again.
const STALE_MINUTES = CLAIM_MINUTES;

const LEVELS = {
  1: { who: "department", roles: null, sms: false },
  2: { who: "administrators", roles: ["admin", "super_admin"], sms: true },
  3: { who: "super admins", roles: ["super_admin"], sms: true },
};

async function escalateEmergency(c, now) {
  const level = c.escalation_level + 1;
  // Move one level only if nobody else did meanwhile (and nobody claimed it).
  const moved = await prisma.case.updateMany({
    where: { id: c.id, escalation_level: c.escalation_level, assigned_responder: null },
    data: { escalation_level: level, escalation_count: { increment: 1 }, status: "escalated" },
  });
  if (!moved.count) return false;
  const minutes = level * CLAIM_MINUTES;
  const missed = await markMissed(c, now);
  await prisma.caseUpdate.create({
    data: {
      case_id: c.id, update_type: "status_change", old_value: c.status, new_value: "escalated",
      note: `Nobody claimed it within ${minutes} minutes. Escalated to the ${LEVELS[level].who} (level ${level} of ${MAX_LEVEL}).${missed ? ` ${missed} on-duty staff missed it.` : ""}`,
      updated_by_name: "system", created_by: "system",
    },
  }).catch(() => {});
  await alertStaff({
    title: level === MAX_LEVEL ? "🔴 EMERGENCY STILL UNCLAIMED" : "🔴 ESCALATED: emergency not claimed",
    body: `${c.case_id || c.id} has had nobody take it for ${minutes} minutes. Open it and claim it now.`,
    type: "panic_alert", relatedCaseId: c.id, departmentId: c.department_id, urgent: true,
    roles: LEVELS[level].roles, sms: LEVELS[level].sms,
    track: { case: { ...c, escalation_level: level }, level },
  });
  return true;
}

export async function runEscalationOnce() {
  const now = new Date();
  let n = 0;
  for (const c of await dueForEscalation(now)) if (await escalateEmergency(c, now)) n++;

  const cutoff = new Date(now.getTime() - STALE_MINUTES * 60 * 1000);
  const stale = await prisma.case.findMany({
    where: { report_source: { not: "panic_alert" }, status: { in: ["received", "dispatched"] }, created_date: { lt: cutoff }, acknowledged_at: null },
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
  return n + stale.length;
}

export function startEscalationLoop() {
  const t = setInterval(() => runEscalationOnce().catch((e) => console.error("[escalation]", e.message)), 60 * 1000);
  t.unref();
}
