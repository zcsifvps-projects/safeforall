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
//   POST /functions/askAnalytics     { question, history }  administrators: a question about these
//                                    numbers, answered by the AI from the report (lib/analyticsAssistant.js)
//
// A super admin sees everything. A department admin sees their department's cases and cases not
// routed yet, the same as their case list, and only their own staff by name. Areas and alert
// records are protected by database rules, so the server reads them after these checks.
import express from "express";
import { prisma, asSystem } from "../db.js";
import { requireAuth, requireRole } from "../auth.js";
import { caseInScope, isSuper } from "../lib/rbac.js";
import { audit } from "../lib/audit.js";
import { periodFrom } from "../lib/analytics.js";
import { loadReport } from "../lib/analyticsLoad.js";
import { aiConfigured, generate, generateJson } from "../lib/ai.js";
import { rateLimit } from "../lib/security.js";
import { planPrompt, cleanPlan, compactReport, answerPrompt, reportMessage, cleanHistory, MAX_QUESTION } from "../lib/analyticsAssistant.js";
import { cleanArea, areaOfCase } from "../lib/areas.js";

const router = express.Router();
const STAFF = ["super_admin", "admin", "responder"];
const fail = (status, message) => Object.assign(new Error(message), { status });
const send = (res, next, e) => (e?.status ? res.status(e.status).json({ error: e.message }) : next(e));
const idOf = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 64) : null);

router.post("/analyticsReport", requireAuth, requireRole("super_admin", "admin"), async (req, res, next) => {
  try {
    const period = periodFrom(req.body || {});
    if (period.error) throw fail(400, period.error);
    const department_id = isSuper(req.user) ? idOf(req.body?.department_id) : null; // others are held to their own
    const report = await loadReport(req.user, { ...period, department_id, area_id: idOf(req.body?.area_id) });
    res.json({ ...report, assistant_available: aiConfigured() });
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

router.post("/askAnalytics", requireAuth, requireRole("super_admin", "admin"), async (req, res, next) => {
  try {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (question.length < 3) throw fail(400, "Type a question");
    if (question.length > MAX_QUESTION) throw fail(400, `Keep the question under ${MAX_QUESTION} characters`);
    if (!aiConfigured()) throw fail(503, "The assistant isn't switched on for this server yet.");
    if (!rateLimit(`askanalytics:${req.user.id}`, 60, 60 * 60 * 1000).ok) throw fail(429, "You've asked a lot of questions this hour. Please try again a little later.");

    const superAdmin = isSuper(req.user);
    const now = new Date();
    // What the caller may narrow to: every department for a super admin, otherwise none.
    const { departments, areas } = await asSystem(async () => ({
      departments: superAdmin ? await prisma.department.findMany({ select: { id: true, name: true } }) : [],
      areas: await prisma.area.findMany({ select: { id: true, name: true, district: true, is_active: true } }),
    }));
    const history = cleanHistory(req.body?.history);

    let raw = null;
    try {
      raw = (await generateJson(planPrompt({ now, departments, areas, superAdmin }), [...history.filter((m) => m.role === "user"), { role: "user", content: question }], { maxTokens: 300, temperature: 0 })).data;
    } catch (e) {
      console.error(`[askAnalytics] plan failed: ${e.message}`); // fall back to the last 30 days, everything the caller may see
    }
    const plan = cleanPlan(raw, { now, departments, areas, superAdmin });

    const blocks = [];
    for (const p of plan.periods) {
      const report = await loadReport(req.user, { from: p.from, to: p.to, department_id: plan.department_id, area_id: plan.area_id });
      blocks.push({ label: p.label, report: compactReport(report) });
    }
    const department = plan.department_id === "none" ? "Not routed to a department" : departments.find((d) => d.id === plan.department_id)?.name || null;
    const area = plan.area_id === "none" ? "Area not known" : areas.find((a) => a.id === plan.area_id)?.name || null;
    const scope = [
      superAdmin ? "This person is a super admin and sees every department." : "This person is a department administrator; the data is their department's cases and cases not routed yet, and only their own staff are named.",
      department ? `The data is narrowed to the department: ${department}.` : "",
      area ? `The data is narrowed to the area: ${area}.` : "",
    ].filter(Boolean).join(" ");

    let answer;
    try {
      answer = await generate(answerPrompt({ now, scope }), [...history, { role: "user", content: reportMessage(question, blocks) }], { maxTokens: 700, temperature: 0.2 });
    } catch (e) {
      console.error(`[askAnalytics] answer failed: ${e.message}`);
      throw fail(503, "The assistant couldn't answer just now. Please try again in a moment.");
    }
    const based_on = plan.periods.map((p) => ({ label: p.label, from: p.from.toISOString(), to: p.to.toISOString() }));
    await audit(req, "ask_analytics", "Analytics", null, { new_value: { question, based_on, department, area, provider: answer.provider } });
    res.json({ answer: answer.text, based_on, department, area });
  } catch (e) { send(res, next, e); }
});

export default router;
