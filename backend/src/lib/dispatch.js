import { prisma, asSystem } from "../db.js";
import { recordRecipients } from "./accountability.js";
import { sendSms } from "./sms.js";
import { pushToEmails } from "./push.js";

// Tell all staff about something urgent: in-app row + push + (for panics) SMS.
// If a departmentId is given, only that department's staff, super admins and staff with no department are told.
// Runs as trusted server logic: a survivor's HELP press must be able to notify officers.
export function alertStaff(opts) {
  return asSystem(() => alertStaffNow(opts));
}

// roles narrows who is alerted (default: all staff). stationIds alerts only the officers of those
// police stations (lib/routing.js: the nearest station goes first). track = { case, level } records
// each person alerted for an emergency case, for accountability (lib/accountability.js).
// excludeIds leaves out people already told (a backup notice after a station alert).
async function alertStaffNow({ title, body, type, relatedCaseId, departmentId = null, urgent = false, sms = false, roles = null, stationIds = null, excludeIds = null, track = null }) {
  const staff = (await prisma.user.findMany({
    where: stationIds
      ? { role: { in: roles || ["admin", "responder"] }, deleted_at: null, suspended: false, station_id: { in: stationIds } }
      : {
        role: { in: roles || ["super_admin", "admin", "responder"] }, deleted_at: null, suspended: false,
        ...(departmentId ? { OR: [{ department_id: departmentId }, { department_id: null }, { role: "super_admin" }] } : {}),
      },
  })).filter((s) => !excludeIds?.includes(s.id));
  if (track) await recordRecipients(track.case, staff, track.level).catch((e) => console.error(`[accountability] recipients not recorded: ${e.message}`));
  await Promise.all(staff.map((s) =>
    prisma.notification.create({ data: { recipient_email: s.email, title, body, type, related_case_id: relatedCaseId || null, created_by: "system" } }).catch(() => {}),
  ));
  const push = await pushToEmails(staff.filter((s) => s.notify_push).map((s) => s.email), {
    title, body, urgent, data: { type, case_id: relatedCaseId || null },
  });
  let smsSent = 0;
  if (sms) {
    const targets = staff.filter((s) => s.phone && s.phone_verified && s.notify_sms);
    const results = await Promise.all(targets.map((s) => sendSms(s.phone, `${title}: ${body}`.slice(0, 300)).catch(() => ({ ok: false }))));
    smsSent = results.filter((r) => r.ok).length;
  }
  return { staff: staff.length, push: push.sent, sms: smsSent, ids: staff.map((s) => s.id) };
}
