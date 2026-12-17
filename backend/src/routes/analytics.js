// Analytics and areas (see lib/analytics.js and lib/areas.js).
//
//   POST /functions/analyticsReport  { days | from, to, department_id, area_id }
//                                    administrators: received, taken and resolved, by department,
//                                    area, officer, incident type and day or week
//   POST /functions/listAreas        staff: the named areas
//   POST /functions/saveArea         { id?, name, district, province, center_lat, center_lng,
//                                      radius_km, is_active }   super admin: add or change an area
//   POST /functions/setCaseArea      { case_id, area_id | null }  staff: say which area a case
//                                    happened in (null goes back to working it out from location)
//   POST /functions/caseArea         { case_id }  staff: a case's area and the areas to choose from
//
// A super admin sees everything. A department admin sees their department's cases and cases not
// routed yet, the same as their case list, and only their own staff by name. Areas and alert
// records are protected by database rules, so the server reads them after these checks.
import express from "express";
import { prisma, asSystem } from "../db.js";
import { requireAuth, requireRole } from "../auth.js";
import { caseInScope, caseDeptWhere, isSuper } from "../lib/rbac.js";
import { audit } from "../lib/audit.js";
import { summarize, periodFrom, MAX_CASES } from "../lib/analytics.js";
import { cleanArea, areaOfCase } from "../lib/areas.js";

const router = express.Router();
const STAFF = ["super_admin", "admin", "responder"];
const fail = (status, message) => Object.assign(new Error(message), { status });
const send = (res, next, e) => (e?.status ? res.status(e.status).json({ error: e.message }) : next(e));
// Reads what the caller may see and summarises it. A super admin sees every case and may narrow
// to one department ("none" for cases not routed yet). Anyone else sees what they see in the case
// list: their department's cases and cases not routed yet.
async function loadReport(actor, { from, to, department_id, area_id } = {}) {
  const scope = isSuper(actor)
    ? (department_id === "none" ? { department_id: null } : department_id ? { department_id: String(department_id) } : {})
    : caseDeptWhere(actor);
  return asSystem(async () => {
    const [areas, departments] = await Promise.all([
      prisma.area.findMany({ orderBy: { name: "asc" } }),
      prisma.department.findMany({ select: { id: true, name: true } }),
    ]);
    let cases = await prisma.case.findMany({
      where: { AND: [scope, { created_date: { gte: from, lt: to } }] },
      select: {
        id: true, case_id: true, created_date: true, status: true, report_source: true, incident_type: true, risk_level: true,
        department_id: true, area_id: true, location_lat: true, location_lng: true, assigned_responder: true,
        acknowledged_at: true, resolved_at: true, escalation_level: true,
      },
      orderBy: { created_date: "asc" },
      take: MAX_CASES + 1,
    });
    const truncated = cases.length > MAX_CASES;
    if (truncated) cases = cases.slice(0, MAX_CASES);
    if (area_id) {
      cases = cases.filter((c) => {
        const a = areaOfCase(c, areas).area;
        return area_id === "none" ? !a : a?.id === area_id;
      });
    }
    const ids = cases.map((c) => c.id);
    const [updates, recipients, staff] = await Promise.all([
      ids.length ? prisma.caseUpdate.findMany({ where: { case_id: { in: ids }, update_type: "assignment" }, select: { case_id: true, new_value: true, created_date: true } }) : [],
      ids.length ? prisma.alertRecipient.findMany({ where: { case_id: { in: ids } }, select: { case_id: true, staff_email: true, on_duty: true, alerted_at: true, seen_at: true, outcome: true, decided_at: true, reason_code: true, reason_at: true } }) : [],
      prisma.user.findMany({
        where: isSuper(actor)
          ? { role: { in: ["super_admin", "admin", "responder"] }, deleted_at: null }
          : { role: { in: ["admin", "responder"] }, department_id: actor.department_id ?? "__none__", deleted_at: null },
        select: { id: true, email: true, login_phone: true, full_name: true, role: true, department_id: true },
        take: 2000,
      }),
    ]);
    // Alerts for these cases may have reached people the caller can't see (another department's
    // staff, or super admins). Count them only for people the caller may see.
    const visible = new Set(staff.map((s) => s.email));
    const roster = isSuper(actor) && department_id
      ? staff.filter((s) => (department_id === "none" ? !s.department_id : s.department_id === department_id))
      : staff;
    const report = summarize({ from, to, cases, updates, recipients: recipients.filter((r) => visible.has(r.staff_email)), areas, departments, staff, roster });
    return {
      ...report, truncated,
      scope: isSuper(actor) ? (department_id ? "department" : "all") : "department",
      filters: { department_id: department_id || null, area_id: area_id || null },
      areas: areas.map((a) => ({ id: a.id, name: a.name, district: a.district, is_active: a.is_active })),
      departments: isSuper(actor) ? departments : departments.filter((d) => d.id === actor.department_id),
    };
  });
}

const idOf = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 64) : null);

router.post("/analyticsReport", requireAuth, requireRole("super_admin", "admin"), async (req, res, next) => {
  try {
    const period = periodFrom(req.body || {});
    if (period.error) throw fail(400, period.error);
    const department_id = isSuper(req.user) ? idOf(req.body?.department_id) : null; // others are held to their own
    res.json(await loadReport(req.user, { ...period, department_id, area_id: idOf(req.body?.area_id) }));
  } catch (e) { send(res, next, e); }
});

router.post("/listAreas", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const areas = await asSystem(() => prisma.area.findMany({ orderBy: [{ is_active: "desc" }, { name: "asc" }] }));
    res.json({ areas });
  } catch (e) { next(e); }
});

router.post("/saveArea", requireAuth, requireRole("super_admin"), async (req, res, next) => {
  try {
    const { data, error } = cleanArea(req.body || {});
    if (error) throw fail(400, error);
    const id = idOf(req.body?.id);
    const isActive = req.body?.is_active === undefined ? undefined : req.body.is_active !== false;
    const area = await asSystem(async () => {
      const clash = await prisma.area.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, district: data.district, ...(id ? { NOT: { id } } : {}) } });
      if (clash) throw fail(409, `There is already an area called ${data.name}${data.district ? ` in ${data.district}` : ""}`);
      if (id) {
        const before = await prisma.area.findUnique({ where: { id } });
        if (!before) throw fail(404, "That area no longer exists");
        const after = await prisma.area.update({ where: { id }, data: { ...data, ...(isActive === undefined ? {} : { is_active: isActive }) } });
        await audit(req, "update_area", "Area", id, { previous_value: before, new_value: after });
        return after;
      }
      const made = await prisma.area.create({ data: { ...data, is_active: isActive ?? true, created_by: req.user.email } });
      await audit(req, "create_area", "Area", made.id, { new_value: made });
      return made;
    });
    res.json({ area });
  } catch (e) { send(res, next, e); }
});

router.post("/setCaseArea", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const caseId = idOf(req.body?.case_id);
    const areaId = idOf(req.body?.area_id);
    const out = await asSystem(async () => {
      const c = caseId ? await prisma.case.findUnique({ where: { id: caseId }, select: { id: true, case_id: true, department_id: true, area_id: true, location_lat: true, location_lng: true } }) : null;
      if (!c) throw fail(404, "Case not found");
      if (!caseInScope(req.user, c)) throw fail(403, "This case belongs to another department");
      const area = areaId ? await prisma.area.findUnique({ where: { id: areaId } }) : null;
      if (areaId && (!area || !area.is_active)) throw fail(400, "Choose an area from the list");
      const areas = await prisma.area.findMany({ where: { OR: [{ is_active: true }, ...(c.area_id ? [{ id: c.area_id }] : [])] } });
      const before = areaOfCase(c, areas).area;
      await prisma.case.update({ where: { id: c.id }, data: { area_id: area?.id || null } });
      const now = areaOfCase({ ...c, area_id: area?.id || null }, areas);
      await prisma.caseUpdate.create({
        data: {
          case_id: c.id, update_type: "note", old_value: before?.name || null, new_value: now.area?.name || null,
          note: area ? `Area set to ${area.name}.` : "Area cleared; it is worked out from the case location again.",
          updated_by_name: req.user.full_name || req.user.email, created_by: req.user.email,
        },
      });
      await audit(req, "set_case_area", "Case", c.id, { related_case_id: c.id, previous_value: { area_id: c.area_id }, new_value: { area_id: area?.id || null } });
      return { area: now.area ? { id: now.area.id, name: now.area.name, district: now.area.district } : null, source: now.source };
    });
    res.json(out);
  } catch (e) { send(res, next, e); }
});

// The area of one case, for the case page.
router.post("/caseArea", requireAuth, requireRole(...STAFF), async (req, res, next) => {
  try {
    const caseId = idOf(req.body?.case_id);
    const out = await asSystem(async () => {
      const c = caseId ? await prisma.case.findUnique({ where: { id: caseId }, select: { id: true, department_id: true, area_id: true, location_lat: true, location_lng: true } }) : null;
      if (!c) throw fail(404, "Case not found");
      if (!caseInScope(req.user, c)) throw fail(403, "This case belongs to another department");
      const areas = await prisma.area.findMany({ orderBy: { name: "asc" } });
      const { area, source } = areaOfCase(c, areas);
      return {
        area: area ? { id: area.id, name: area.name, district: area.district } : null, source,
        choices: areas.filter((a) => a.is_active).map((a) => ({ id: a.id, name: a.name, district: a.district })),
      };
    });
    res.json(out);
  } catch (e) { send(res, next, e); }
});

export default router;
