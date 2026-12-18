// Accountability for emergency alerts: who was alerted, who saw it, who claimed it, who let the
// deadline pass, and why.
//
// An emergency case is unclaimed while nobody is assigned to it. Every CLAIM_MINUTES it stays
// unclaimed it escalates one level, up to MAX_LEVEL:
//   level 1  the department is alerted again
//   level 2  the department's administrators and the super admins, by SMS too
//   level 3  the super admins, by SMS
// When a deadline passes, everyone who was alerted while on duty and still hasn't got a decision
// is marked "missed" and asked why the next time they open the console. Off-duty staff are
// alerted as backup but never marked missed. Claiming the case closes the round: the claimer is
// "claimed", everyone else still waiting is "taken_by_other". Releasing or transferring a case
// opens a new round with a fresh clock.
//
// Ordinary reports (not emergency alerts) keep the single escalation in lib/escalation.js.
import { prisma, asSystem } from "../db.js";

export const CLAIM_MINUTES = Number(process.env.ESCALATION_MINUTES) || 5;
export const MAX_LEVEL = 3;
const MINUTE = 60 * 1000;
// The escalation check runs once a minute; allow for that when deciding whose deadline passed.
const SLACK = 45 * 1000;

export const REASONS = {
  busy_other_case: "I was attending another case",
  did_not_see: "I didn't see the alert",
  no_transport: "No transport, or I couldn't get there",
  outside_area: "It was outside my area",
  technical_problem: "Phone, network or app problem",
  other: "Other",
};

export const isEmergency = (c) => c?.report_source === "panic_alert";
const onDuty = (u) => u.is_available !== false && !u.suspended;

// Records who an alert reached. Called by lib/dispatch.js with the staff it alerted. Someone
// alerted again in the same round keeps their first record, except that a person who was off
// duty at first and is on duty now starts their own deadline from now.
export async function recordRecipients(c, staff, level) {
  if (!c || !staff.length) return;
  const round = c.claim_round ?? 0;
  await prisma.alertRecipient.createMany({
    data: staff.map((s) => ({ case_id: c.id, claim_round: round, staff_id: s.id, staff_email: s.email, level, on_duty: onDuty(s) })),
    skipDuplicates: true,
  });
  const nowOnDuty = staff.filter(onDuty).map((s) => s.id);
  if (nowOnDuty.length) {
    await prisma.alertRecipient.updateMany({
      where: { case_id: c.id, claim_round: round, staff_id: { in: nowOnDuty }, on_duty: false, outcome: null },
      data: { on_duty: true, alerted_at: new Date(), level },
    });
  }
}

// A deadline passed with nobody assigned: on-duty recipients alerted at least one full period
// ago and still undecided have missed it.
export async function markMissed(c, now = new Date()) {
  const r = await prisma.alertRecipient.updateMany({
    where: {
      case_id: c.id, claim_round: c.claim_round ?? 0, outcome: null, on_duty: true,
      alerted_at: { lt: new Date(now.getTime() - CLAIM_MINUTES * MINUTE + SLACK) },
    },
    data: { outcome: "missed", decided_at: now },
  });
  return r.count;
}

// Someone took the case (themselves, or assigned by an administrator).
export async function markClaimed(caseId, staffId) {
  return asSystem(async () => {
    const c = await prisma.case.findUnique({ where: { id: caseId }, select: { id: true, claim_round: true, escalation_level: true, report_source: true } });
    if (!c || !isEmergency(c)) return;
    const staff = await prisma.user.findUnique({ where: { id: staffId }, select: { id: true, email: true, is_available: true } });
    if (!staff) return;
    const round = c.claim_round ?? 0;
    const now = new Date();
    await prisma.alertRecipient.createMany({
      data: [{ case_id: c.id, claim_round: round, staff_id: staff.id, staff_email: staff.email, level: c.escalation_level, on_duty: staff.is_available !== false }],
      skipDuplicates: true,
    });
    await prisma.alertRecipient.updateMany({ where: { case_id: c.id, claim_round: round, staff_id: staff.id }, data: { outcome: "claimed", decided_at: now } });
    await prisma.alertRecipient.updateMany({ where: { case_id: c.id, claim_round: round, outcome: null }, data: { outcome: "taken_by_other", decided_at: now } });
  }).catch((e) => console.error(`[accountability] claim not recorded: ${e.message}`));
}

// Fields that put a case back to "nobody has it": a new round, a fresh clock.
export const reopenedClaim = () => ({ unclaimed_since: new Date(), escalation_level: 0, claim_round: { increment: 1 } });

// The emergency cases whose next deadline has passed.
export async function dueForEscalation(now = new Date()) {
  const open = await prisma.case.findMany({
    where: { report_source: "panic_alert", assigned_responder: null, status: { notIn: ["resolved", "failed", "closed"] }, escalation_level: { lt: MAX_LEVEL } },
    select: { id: true, case_id: true, department_id: true, status: true, created_date: true, unclaimed_since: true, escalation_level: true, claim_round: true, report_source: true, risk_level: true },
    take: 200,
  });
  return open.filter((c) => now - (c.unclaimed_since || c.created_date) >= (c.escalation_level + 1) * CLAIM_MINUTES * MINUTE);
}
