// Accountability for emergency alerts (see lib/accountability.js).
//
//   POST /functions/markAlertSeen        { case_id }                 staff opened the alert or case
//   POST /functions/myMissedAlerts                                    the caller's missed alerts that
//                                                                     still need a reason
//   POST /functions/explainMissedAlert   { id, reason_code, note }   why they didn't take it
//   POST /functions/releaseCase          { case_id, reason }         give back a claimed emergency;
//                                                                     a reason is required
//   POST /functions/caseAlertRecipients  { case_id }                 administrators: who was alerted
//                                                                     about a case and what came of it
//
// The records are protected by database rules (staff read only their own), so the server reads
// and writes them after checking who is asking.
import express from "express";
import { prisma, asSystem } from "../db.js";
import { requireAuth, requireRole } from "../auth.js";
import { caseInScope } from "../lib/rbac.js";
import { isAdmin } from "../policies.js";
import { audit } from "../lib/audit.js";
import { alertStaff } from "../lib/dispatch.js";
import { REASONS, CLAIM_MINUTES, reopenedClaim, isEmergency } from "../lib/accountability.js";

const router = express.Router();
const STAFF = ["super_admin", "admin", "responder"];
const fail = (status, message) => Object.assign(new Error(message), { status });
const send = (res, next, e) => (e?.status ? res.status(e.status).json({ error: e.message }) : next(e));
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

router.post("/markAlertSeen", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const caseId = String(req.body?.case_id || "");
    const r = await asSystem(() => prisma.alertRecipient.updateMany({ where: { case_id: caseId, staff_id: req.user.id, seen_at: null }, data: { seen_at: new Date() } }));
    res.json({ success: true, marked: r.count });
  } catch (e) { next(e); }
});

router.post("/myMissedAlerts", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const rows = await asSystem(async () => {
      const missed = await prisma.alertRecipient.findMany({
        where: { staff_id: req.user.id, outcome: "missed", reason_at: null },
        orderBy: { alerted_at: "desc" }, take: 20,
      });
      if (!missed.length) return [];
      const cases = await prisma.case.findMany({ where: { id: { in: [...new Set(missed.map((m) => m.case_id))] } }, select: { id: true, case_id: true, status: true } });
      const claims = await prisma.alertRecipient.findMany({ where: { case_id: { in: cases.map((c) => c.id) }, outcome: "claimed" }, select: { case_id: true, claim_round: true, staff_email: true, decided_at: true } });
      const claimers = await prisma.user.findMany({ where: { email: { in: claims.map((c) => c.staff_email) } }, select: { email: true, full_name: true } });
      return missed.map((m) => {
        const c = cases.find((x) => x.id === m.case_id);
        const claim = claims.find((x) => x.case_id === m.case_id && x.claim_round === m.claim_round);
        return {
          id: m.id, case_id: m.case_id, case_ref: c?.case_id || m.case_id, alerted_at: m.alerted_at, seen_at: m.seen_at, missed_at: m.decided_at,
          claimed_by: claim ? claimers.find((u) => u.email === claim.staff_email)?.full_name || "another officer" : null, claimed_at: claim?.decided_at || null,
        };
      });
    });
    res.json({ missed: rows, reasons: REASONS, claim_minutes: CLAIM_MINUTES });
  } catch (e) { next(e); }
});

router.post("/explainMissedAlert", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const code = String(req.body?.reason_code || "");
    const note = text(req.body?.note, 500) || null;
    if (!REASONS[code]) throw fail(400, "Choose a reason");
    if (code === "other" && (!note || note.length < 5)) throw fail(400, "Say briefly what happened");
    const id = String(req.body?.id || "");
    const r = await asSystem(() => prisma.alertRecipient.updateMany({
      where: { id, staff_id: req.user.id, outcome: "missed", reason_at: null },
      data: { reason_code: code, reason_note: note, reason_at: new Date() },
    }));
    if (!r.count) throw fail(404, "That alert isn't waiting for your reason");
    await audit(req, "explain_missed_alert", "AlertRecipient", id, { new_value: { reason_code: code, note } });
    res.json({ success: true });
  } catch (e) { send(res, next, e); }
});

// Give back an emergency you can't deal with. It goes back to the department straight away with
// a fresh claiming round, and the reason is kept on the case.
router.post("/releaseCase", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const reason = text(req.body?.reason, 500);
    if (reason.length < 10) throw fail(400, "Explain why you are giving this case back (at least 10 characters)");
    const out = await prisma.$transaction(async (tx) => {
      const c = await tx.case.findUnique({ where: { id: String(req.body?.case_id || "") } });
      if (!c) throw fail(404, "Case not found");
      if (!caseInScope(req.user, c)) throw fail(403, "This case belongs to another department");
      if (!c.assigned_responder) throw fail(400, "Nobody has this case");
      if (c.assigned_responder !== req.user.email && !isAdmin(req.user)) throw fail(403, "Only the person who has this case, or an administrator, can release it");
      if (["resolved", "closed", "failed"].includes(c.status)) throw fail(400, "This case is already closed");
      const r = await tx.case.updateMany({
        where: { id: c.id, assigned_responder: c.assigned_responder },
        data: { assigned_responder: null, assigned_responder_name: null, acknowledged_at: null, acknowledged_by: null, status: "received", ...reopenedClaim() },
      });
      if (!r.count) throw fail(409, "Someone else just changed this case. Refresh and try again.");
      // The emergency shows as a live alert again so anyone can take it.
      await tx.panicAlert.updateMany({ where: { linked_case_id: c.id }, data: { status: "triggered", responder_email: null, responder_name: null } });
      await tx.caseUpdate.create({
        data: {
          case_id: c.id, update_type: "assignment", old_value: c.assigned_responder, new_value: null,
          note: `Released by ${req.user.full_name || req.user.email}: ${reason}`, updated_by_name: req.user.full_name || req.user.email, created_by: req.user.email,
        },
      });
      await audit(req, "release_case", "Case", c.id, { related_case_id: c.id, previous_value: { assigned_responder: c.assigned_responder }, new_value: { reason } }, tx);
      return { ...c, claim_round: (c.claim_round ?? 0) + 1 };
    });
    await alertStaff({
      departmentId: out.department_id, title: isEmergency(out) ? "🔴 Emergency needs someone" : "Case needs someone",
      body: `${out.case_id || out.id} was given back and needs someone to take it.`, type: isEmergency(out) ? "panic_alert" : "case_update",
      relatedCaseId: out.id, urgent: true, track: isEmergency(out) ? { case: out, level: 0 } : null,
    });
    res.json({ success: true });
  } catch (e) { send(res, next, e); }
});

router.post("/caseAlertRecipients", requireAuth, requireRole("super_admin", "admin"), async (req, res, next) => {
  try {
    const c = await prisma.case.findUnique({ where: { id: String(req.body?.case_id || "") }, select: { id: true, department_id: true, claim_round: true, escalation_level: true } });
    if (!c || !caseInScope(req.user, c)) throw fail(403, "You can't see this case");
    const rows = await asSystem(() => prisma.alertRecipient.findMany({ where: { case_id: c.id }, orderBy: [{ claim_round: "desc" }, { alerted_at: "asc" }] }));
    const people = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.staff_id) } }, select: { id: true, full_name: true, role: true } });
    res.json({
      claim_round: c.claim_round, escalation_level: c.escalation_level, reasons: REASONS,
      recipients: rows.map((r) => {
        const p = people.find((x) => x.id === r.staff_id);
        return {
          id: r.id, round: r.claim_round, name: p?.full_name || r.staff_email, role: p?.role || null, level: r.level, on_duty: r.on_duty,
          alerted_at: r.alerted_at, seen_at: r.seen_at, outcome: r.outcome, decided_at: r.decided_at,
          reason: r.reason_code ? (r.reason_code === "other" ? r.reason_note : REASONS[r.reason_code] + (r.reason_note ? ` (${r.reason_note})` : "")) : null,
        };
      }),
    });
  } catch (e) { send(res, next, e); }
});

export default router;
