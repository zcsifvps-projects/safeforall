// Analytics and areas through the API: who may see which numbers, who may change areas, and
// setting a case's area. Against a real PostgreSQL database.
//
//   TEST_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/beka_test npm run test:analytics-api
//
// Same safety rules as auth.test.js: only TEST_DATABASE_URL is used, never the live database,
// and what is made here is deleted at the end. Skipped without TEST_DATABASE_URL.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "analytics-api-test-3f9a2c7e1b5d8f0a4c6e9b2d7f1a3c5e8b0d2f4a";
process.env.ADMIN_MFA = "off";
process.env.CORS_ORIGINS = "https://app.test";
delete process.env.AFRICALA_API_TOKEN;
delete process.env.SMTP_HOST;

const testDb = process.env.TEST_DATABASE_URL;
const sameAsLive = !!testDb && testDb === process.env.DATABASE_URL;
if (testDb && !sameAsLive) process.env.DATABASE_URL = testDb;
const { prisma } = await import("../src/db.js");
let dbReady = !!testDb && !sameAsLive;
if (dbReady) { try { await prisma.$queryRaw`SELECT 1`; } catch { dbReady = false; } }

const { buildApp } = await import("../src/app.js");
const { hashPassword } = await import("../src/lib/passwords.js");

const tag = crypto.randomBytes(4).toString("hex");
const PASSWORD = "Analytics-test-pass-7";
const MOBILE = { "X-BEKA-Client": "mobile" };

test("analytics and areas", { skip: !dbReady && "set TEST_DATABASE_URL to a throwaway database to run these" }, async (t) => {
  const server = buildApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  const deptA = await prisma.department.create({ data: { code: `AA${tag}`, name: `Analytics A ${tag}`, handles: [] } });
  const deptB = await prisma.department.create({ data: { code: `AB${tag}`, name: `Analytics B ${tag}`, handles: [] } });
  const madeIds = [];
  const person = async (name, data) => {
    const u = await prisma.user.create({ data: { email: `${name}-${tag}@analytics.test`, full_name: `Test ${name} ${tag}`, email_verified: true, password_hash: await hashPassword(PASSWORD), created_by: "test", ...data } });
    madeIds.push(u.id);
    return u;
  };
  const superAdmin = await person("super", { role: "super_admin" });
  const adminA = await person("admina", { role: "admin", department_id: deptA.id });
  const officerA = await person("officera", { role: "responder", department_id: deptA.id });
  const officerB = await person("officerb", { role: "responder", department_id: deptB.id });
  const survivor = await person("survivor", { role: "survivor" });

  const caseIds = [];
  const areaIds = [];
  const kase = async (data) => {
    const c = await prisma.case.create({ data: { incident_type: "physical_violence", description: "analytics test", created_by: survivor.email, reporter_email: survivor.email, ...data } });
    caseIds.push(c.id);
    return c;
  };
  // Department A: two cases in Mtendere (by location), one taken. Department B: one case.
  const inA1 = await kase({ department_id: deptA.id, location_lat: -15.401, location_lng: 28.356, assigned_responder: officerA.email, acknowledged_at: new Date().toISOString(), status: "acknowledged" });
  const inA2 = await kase({ department_id: deptA.id, location_lat: -15.403, location_lng: 28.354 });
  const inB = await kase({ department_id: deptB.id, assigned_responder: officerB.email, status: "assigned" });

  t.after(async () => {
    server.close();
    await prisma.caseUpdate.deleteMany({ where: { case_id: { in: caseIds } } }).catch(() => {});
    await prisma.case.deleteMany({ where: { id: { in: caseIds } } }).catch(() => {});
    await prisma.area.deleteMany({ where: { id: { in: areaIds } } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { OR: [{ actor_id: { in: madeIds } }, { entity_id: { in: [...madeIds, ...caseIds, ...areaIds] } }] } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: madeIds } } });
    await prisma.department.deleteMany({ where: { id: { in: [deptA.id, deptB.id] } } }).catch(() => {});
    await prisma.$disconnect();
  });

  const http = async (method, url, { body, headers = {} } = {}) => {
    const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...MOBILE, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* empty */ }
    return { status: r.status, json };
  };
  const tokenOf = async (u) => (await http("POST", "/auth/login", { body: { email: u.email, password: PASSWORD } })).json.access_token;
  const tok = { super: await tokenOf(superAdmin), adminA: await tokenOf(adminA), officerA: await tokenOf(officerA), officerB: await tokenOf(officerB), survivor: await tokenOf(survivor) };
  const fn = (name, token, body = {}) => http("POST", `/functions/${name}`, { body, headers: { authorization: `Bearer ${token}` } });

  let mtendere;
  await t.test("only the super admin adds and changes areas", async () => {
    const body = { name: `Mtendere ${tag}`, district: "Lusaka", province: "Lusaka", center_lat: -15.402, center_lng: 28.355, radius_km: 1.5 };
    assert.equal((await fn("saveArea", tok.adminA, body)).status, 403);
    assert.equal((await fn("saveArea", tok.officerA, body)).status, 403);
    const r = await fn("saveArea", tok.super, body);
    assert.equal(r.status, 200);
    mtendere = r.json.area;
    areaIds.push(mtendere.id);
    assert.equal((await fn("saveArea", tok.super, { ...body, name: body.name.toUpperCase() })).status, 409, "no second area with the same name in the same district");
    assert.equal((await fn("saveArea", tok.super, { ...body, center_lat: 0, center_lng: 0 })).status, 400);
    assert.equal((await fn("listAreas", tok.officerA)).json.areas.some((a) => a.id === mtendere.id), true, "staff can read the list");
    assert.equal((await fn("listAreas", tok.survivor)).status, 403);
  });

  await t.test("areas can't be reached through the general data API", async () => {
    const r = await http("GET", "/entities/Area", { headers: { authorization: `Bearer ${tok.super}` } });
    assert.notEqual(r.status, 200);
  });

  await t.test("a department admin sees their department only", async () => {
    const r = await fn("analyticsReport", tok.adminA, { days: 7 });
    assert.equal(r.status, 200);
    const mine = r.json.by_department.find((d) => d.id === deptA.id);
    assert.equal(mine.received, 2);
    assert.equal(mine.taken, 1);
    assert.ok(!r.json.by_department.some((d) => d.id === deptB.id), "nothing from department B");
    assert.ok(!r.json.by_officer.some((p) => p.contact === officerB.email), "and not B's officers");
    assert.ok(r.json.by_officer.some((p) => p.contact === officerA.email));
    const area = r.json.by_area.find((a) => a.id === mtendere.id);
    assert.equal(area.received, 2, "both cases fall inside Mtendere by location");
    // Trying to look at another department is ignored.
    const other = await fn("analyticsReport", tok.adminA, { days: 7, department_id: deptB.id });
    assert.ok(!other.json.by_department.some((d) => d.id === deptB.id));
  });

  await t.test("the super admin sees every department and can narrow to one", async () => {
    const all = await fn("analyticsReport", tok.super, { days: 7 });
    assert.ok(all.json.by_department.some((d) => d.id === deptA.id));
    assert.ok(all.json.by_department.some((d) => d.id === deptB.id));
    const onlyB = await fn("analyticsReport", tok.super, { days: 7, department_id: deptB.id });
    assert.deepEqual(onlyB.json.by_department.map((d) => d.id), [deptB.id]);
    assert.equal(onlyB.json.totals.received, 1);
    const inArea = await fn("analyticsReport", tok.super, { days: 7, area_id: mtendere.id });
    assert.equal(inArea.json.totals.received, 2);
  });

  await t.test("responders and survivors can't see analytics", async () => {
    assert.equal((await fn("analyticsReport", tok.officerA, { days: 7 })).status, 403);
    assert.equal((await fn("analyticsReport", tok.survivor, { days: 7 })).status, 403);
    assert.equal((await fn("analyticsReport", tok.super, { from: "2026-12-10", to: "2026-12-01" })).status, 400);
  });

  await t.test("staff set a case's area, within their department, and it is recorded", async () => {
    const kalingalinga = (await fn("saveArea", tok.super, { name: `Kalingalinga ${tag}`, district: "Lusaka", center_lat: -15.41, center_lng: 28.335, radius_km: 1.2 })).json.area;
    areaIds.push(kalingalinga.id);
    assert.equal((await fn("setCaseArea", tok.officerB, { case_id: inA2.id, area_id: kalingalinga.id })).status, 403, "another department's case");
    assert.equal((await fn("setCaseArea", tok.survivor, { case_id: inA2.id, area_id: kalingalinga.id })).status, 403);
    assert.equal((await fn("setCaseArea", tok.officerA, { case_id: inA2.id, area_id: "nope" })).status, 400);
    const r = await fn("setCaseArea", tok.officerA, { case_id: inA2.id, area_id: kalingalinga.id });
    assert.equal(r.status, 200);
    assert.equal(r.json.source, "set");
    assert.equal((await prisma.case.findUnique({ where: { id: inA2.id } })).area_id, kalingalinga.id);
    assert.ok(await prisma.caseUpdate.findFirst({ where: { case_id: inA2.id, new_value: kalingalinga.name } }));
    const view = await fn("caseArea", tok.officerA, { case_id: inA2.id });
    assert.equal(view.json.area.id, kalingalinga.id);
    // Clearing it goes back to the location.
    const back = await fn("setCaseArea", tok.officerA, { case_id: inA2.id, area_id: null });
    assert.equal(back.json.area.id, mtendere.id);
    assert.equal(back.json.source, "location");
  });

  await t.test("a survivor can't set the area of their own case", async () => {
    await http("PUT", `/entities/Case/${inA1.id}`, { body: { area_id: mtendere.id }, headers: { authorization: `Bearer ${tok.survivor}` } });
    assert.equal((await prisma.case.findUnique({ where: { id: inA1.id } })).area_id, null);
  });

  // The assistant. Gemini is stood in for by catching its requests, so the test can see exactly
  // what would be sent to it and decide what it answers.
  const ai = { plan: null, planFails: false, answerFails: false, sent: [] };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes("generativelanguage.googleapis.com")) return realFetch(url, init);
    const body = JSON.parse(init.body);
    const isPlan = !!body.generationConfig?.responseMimeType;
    ai.sent.push({ isPlan, text: JSON.stringify(body) });
    if ((isPlan && ai.planFails) || (!isPlan && ai.answerFails)) return new Response(JSON.stringify({ error: { message: "down" } }), { status: 500 });
    const text = isPlan ? JSON.stringify(ai.plan || {}) : "Mtendere received 2 cases in the last 30 days; 1 was taken.";
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const ask = (token, question, extra = {}) => fn("askAnalytics", token, { question, ...extra });

  await t.test("assistant: says so when it isn't switched on", async () => {
    delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
    const r = await ask(tok.adminA, "How many cases this week?");
    assert.equal(r.status, 503);
    process.env.GEMINI_API_KEY = "test-key";
  });

  await t.test("assistant: administrators only, with a sensible question", async () => {
    assert.equal((await ask(tok.officerA, "How many cases?")).status, 403);
    assert.equal((await ask(tok.survivor, "How many cases?")).status, 403);
    assert.equal((await ask(tok.adminA, "?")).status, 400);
    assert.equal((await ask(tok.adminA, "x".repeat(501))).status, 400);
  });

  await t.test("assistant: a department admin can't be steered into another department", async () => {
    ai.sent = []; ai.plan = { periods: [], department_id: deptB.id, area_id: null };
    const r = await ask(tok.adminA, "How is the other department doing?");
    assert.equal(r.status, 200);
    assert.ok(r.json.answer.includes("Mtendere"));
    assert.equal(r.json.based_on[0].label, "Last 30 days");
    assert.equal(r.json.department, null);
    const answerCall = ai.sent.find((x) => !x.isPlan).text;
    assert.ok(answerCall.includes(deptA.name), "their own department's numbers");
    assert.ok(!answerCall.includes(deptB.name), "nothing about the other department");
    assert.ok(!answerCall.includes(officerB.full_name), "or its officers");
    assert.ok(answerCall.includes(officerA.full_name), "their own officers are named (agreed)");
    const planCall = ai.sent.find((x) => x.isPlan).text;
    assert.ok(!planCall.includes(deptB.id), "the department list isn't offered to a department admin");
  });

  await t.test("assistant: nothing about survivors or contact details goes to the AI", async () => {
    const all = ai.sent.map((x) => x.text).join("\n");
    for (const secret of [survivor.email, "analytics test", inA1.id, inA2.id, officerA.email, "-15.401"]) {
      assert.ok(!all.includes(secret), `${secret} must not be sent`);
    }
  });

  await t.test("assistant: the super admin can narrow to an area, and the question is recorded", async () => {
    ai.sent = []; ai.plan = { periods: [{ from: "2026-01-01", to: "2026-12-31", label: "This year" }], department_id: null, area_id: mtendere.id };
    const r = await ask(tok.super, "How many cases in Mtendere this year?");
    assert.equal(r.status, 200);
    assert.equal(r.json.area, mtendere.name);
    assert.equal(r.json.based_on[0].label, "This year");
    const logged = await prisma.auditLog.findFirst({ where: { action_type: "ask_analytics", actor_id: superAdmin.id } });
    assert.ok(JSON.stringify(logged.new_value).includes("Mtendere this year"));
  });

  await t.test("assistant: if planning fails it still answers about the last 30 days; if answering fails it says so", async () => {
    ai.planFails = true;
    const r = await ask(tok.adminA, "How many cases?");
    assert.equal(r.status, 200);
    assert.equal(r.json.based_on[0].label, "Last 30 days");
    ai.planFails = false; ai.answerFails = true;
    const down = await ask(tok.adminA, "How many cases?");
    assert.equal(down.status, 503);
    assert.ok(down.json.error.includes("couldn't answer"));
    ai.answerFails = false;
    globalThis.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
  });

  await t.test("switching an area off stops new matches, and it can't be chosen", async () => {
    await fn("saveArea", tok.super, { id: mtendere.id, name: mtendere.name, district: "Lusaka", center_lat: -15.402, center_lng: 28.355, radius_km: 1.5, is_active: false });
    const r = await fn("analyticsReport", tok.super, { days: 7, department_id: deptA.id });
    assert.ok(!r.json.by_area.some((a) => a.id === mtendere.id));
    assert.equal((await fn("setCaseArea", tok.officerA, { case_id: inB.id, area_id: mtendere.id })).status, 403, "and B's case is still not A's");
    assert.equal((await fn("setCaseArea", tok.officerA, { case_id: inA1.id, area_id: mtendere.id })).status, 400);
  });
});
