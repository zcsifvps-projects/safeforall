// Accountability for emergency alerts: who was alerted, who saw it, who claimed it, who missed it,
// the escalation ladder, reasons, and releasing a case. Against a real PostgreSQL database.
//
//   TEST_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/beka_test npm run test:accountability
//
// Same safety rules as auth.test.js: only TEST_DATABASE_URL is used, never the live database,
// and what is made here is deleted at the end. Skipped without TEST_DATABASE_URL. Time is moved
// by back-dating records, then running the escalation check once.
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "accountability-test-8c3e1a6f9b2d5e8a1c4f7b0d3e6a9c2f5b8e1d4a";
process.env.ADMIN_MFA = "off";
process.env.CORS_ORIGINS = "https://app.test";
delete process.env.AFRICALA_API_TOKEN;
delete process.env.SMTP_HOST;
delete process.env.ESCALATION_MINUTES;

const testDb = process.env.TEST_DATABASE_URL;
const sameAsLive = !!testDb && testDb === process.env.DATABASE_URL;
if (testDb && !sameAsLive) process.env.DATABASE_URL = testDb;
const { prisma } = await import("../src/db.js");
let dbReady = !!testDb && !sameAsLive;
if (dbReady) { try { await prisma.$queryRaw`SELECT 1`; } catch { dbReady = false; } }

const { buildApp } = await import("../src/app.js");
const { hashPassword } = await import("../src/lib/passwords.js");
const { runEscalationOnce } = await import("../src/lib/escalation.js");
const { CLAIM_MINUTES: D } = await import("../src/lib/accountability.js"); // the claim deadline in minutes (10 unless set)

const tag = crypto.randomBytes(4).toString("hex");
const PASSWORD = "Accountability-test-pass-5";
const MOBILE = { "X-BEKA-Client": "mobile" };
const MIN = 60 * 1000;

test("emergency alert accountability", { skip: !dbReady && "set TEST_DATABASE_URL to a throwaway database to run these" }, async (t) => {
  const server = buildApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;

  // Emergencies go to the department that handles "other"; use that one, or make it.
  let dept = await prisma.department.findFirst({ where: { is_active: true, handles: { has: "other" } }, orderBy: { created_date: "asc" } });
  const madeDept = !dept;
  if (!dept) dept = await prisma.department.create({ data: { code: `AC${tag}`, name: "Accountability test", handles: ["other"] } });
  const madeIds = [];
  const person = async (name, data) => {
    const u = await prisma.user.create({ data: { email: `${name}-${tag}@accountability.test`, email_verified: true, password_hash: await hashPassword(PASSWORD), created_by: "test", ...data } });
    madeIds.push(u.id);
    return u;
  };
  const admin = await person("admin", { role: "admin", department_id: dept.id });
  const onDuty = await person("onduty", { role: "responder", department_id: dept.id, is_available: true });
  const offDuty = await person("offduty", { role: "responder", department_id: dept.id, is_available: false });
  const survivor = await person("survivor", { role: "survivor" });

  const caseIds = [];
  t.after(async () => {
    server.close();
    await prisma.alertRecipient.deleteMany({ where: { case_id: { in: caseIds } } }).catch(() => {});
    await prisma.caseUpdate.deleteMany({ where: { case_id: { in: caseIds } } }).catch(() => {});
    await prisma.panicAlert.deleteMany({ where: { linked_case_id: { in: caseIds } } }).catch(() => {});
    await prisma.notification.deleteMany({ where: { related_case_id: { in: caseIds } } }).catch(() => {});
    await prisma.case.deleteMany({ where: { id: { in: caseIds } } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { OR: [{ actor_id: { in: madeIds } }, { entity_id: { in: madeIds } }] } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: madeIds } } });
    if (madeDept) await prisma.department.delete({ where: { id: dept.id } }).catch(() => {});
    await prisma.$disconnect();
  });

  const http = async (method, url, { body, headers = {} } = {}) => {
    const r = await fetch(base + url, { method, headers: { "content-type": "application/json", ...MOBILE, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* empty */ }
    return { status: r.status, json };
  };
  const tokenOf = async (u) => (await http("POST", "/auth/login", { body: { email: u.email, password: PASSWORD } })).json.access_token;
  const as = (token) => ({ authorization: `Bearer ${token}` });
  const tok = { admin: await tokenOf(admin), onDuty: await tokenOf(onDuty), offDuty: await tokenOf(offDuty), survivor: await tokenOf(survivor) };
  const fn = (name, token, body = {}) => http("POST", `/functions/${name}`, { body, headers: as(token) });
  const rowOf = (caseId, u, round = 0) => prisma.alertRecipient.findUnique({ where: { case_id_claim_round_staff_id: { case_id: caseId, claim_round: round, staff_id: u.id } } });
  // Pretend `minutes` have passed since the case (and its alerts) started.
  const age = async (caseId, minutes) => {
    const at = new Date(Date.now() - minutes * MIN);
    await prisma.case.update({ where: { id: caseId }, data: { created_date: at } });
    await prisma.alertRecipient.updateMany({ where: { case_id: caseId, outcome: null }, data: { alerted_at: at } });
  };

  let caseId, alertId;
  await t.test("an emergency records everyone alerted, and whether they were on duty", async () => {
    const r = await fn("triggerEmergency", tok.survivor, { location_lat: -15.42, location_lng: 28.28 });
    assert.equal(r.status, 200);
    caseId = r.json.case_id; alertId = r.json.alert_id;
    caseIds.push(caseId);
    assert.equal((await rowOf(caseId, onDuty)).on_duty, true);
    assert.equal((await rowOf(caseId, offDuty)).on_duty, false);
    assert.equal((await rowOf(caseId, admin)).level, 0);
    assert.equal(await rowOf(caseId, survivor), null);
  });

  await t.test("opening the alert records when it was seen", async () => {
    assert.equal((await fn("markAlertSeen", tok.onDuty, { case_id: caseId })).json.marked, 1);
    assert.ok((await rowOf(caseId, onDuty)).seen_at);
    assert.equal((await rowOf(caseId, offDuty)).seen_at, null);
  });

  await t.test("nothing escalates before the deadline", async () => {
    await age(caseId, D - 2);
    await runEscalationOnce();
    assert.equal((await prisma.case.findUnique({ where: { id: caseId } })).escalation_level, 0);
  });

  await t.test("after the deadline unclaimed: escalated once, on-duty staff missed it, off-duty staff did not", async () => {
    await age(caseId, D + 1);
    await runEscalationOnce();
    const c = await prisma.case.findUnique({ where: { id: caseId } });
    assert.equal(c.escalation_level, 1);
    assert.equal(c.status, "escalated");
    assert.equal((await rowOf(caseId, onDuty)).outcome, "missed");
    assert.equal((await rowOf(caseId, admin)).outcome, "missed");
    assert.equal((await rowOf(caseId, offDuty)).outcome, null, "off-duty staff are backup, never blamed");
    await runEscalationOnce();
    assert.equal((await prisma.case.findUnique({ where: { id: caseId } })).escalation_level, 1, "one level per deadline");
    const note = await prisma.caseUpdate.findFirst({ where: { case_id: caseId, new_value: "escalated" } });
    assert.match(note.note, /level 1 of 3/);
  });

  await t.test("after two deadlines it goes to the administrators", async () => {
    await age(caseId, 2 * D + 1);
    await runEscalationOnce();
    assert.equal((await prisma.case.findUnique({ where: { id: caseId } })).escalation_level, 2);
  });

  await t.test("a missed alert asks for a reason, once", async () => {
    let r = await fn("myMissedAlerts", tok.onDuty);
    assert.equal(r.status, 200);
    const mine = r.json.missed.find((m) => m.case_id === caseId);
    assert.ok(mine, "the missed alert is listed");
    assert.ok(mine.seen_at, "it shows they had opened it");
    assert.ok(r.json.reasons.did_not_see);
    assert.equal((await fn("explainMissedAlert", tok.onDuty, { id: mine.id, reason_code: "made_up" })).status, 400);
    assert.equal((await fn("explainMissedAlert", tok.onDuty, { id: mine.id, reason_code: "other" })).status, 400, "Other needs a few words");
    assert.equal((await fn("explainMissedAlert", tok.admin, { id: mine.id, reason_code: "busy_other_case" })).status, 404, "only the person themselves can answer");
    r = await fn("explainMissedAlert", tok.onDuty, { id: mine.id, reason_code: "busy_other_case", note: "At GBV-2026-0102 in Kalingalinga" });
    assert.equal(r.status, 200);
    assert.equal((await fn("explainMissedAlert", tok.onDuty, { id: mine.id, reason_code: "did_not_see" })).status, 404, "answered already");
    assert.equal((await fn("myMissedAlerts", tok.onDuty)).json.missed.some((m) => m.case_id === caseId), false);
    assert.equal((await rowOf(caseId, onDuty)).reason_code, "busy_other_case");
  });

  await t.test("claiming stops the escalation and closes the round", async () => {
    const r = await fn("acknowledgeAlert", tok.offDuty, { alert_id: alertId });
    assert.equal(r.status, 200);
    assert.equal((await rowOf(caseId, offDuty)).outcome, "claimed");
    assert.equal((await rowOf(caseId, onDuty)).outcome, "missed", "a miss stays a miss");
    await age(caseId, 6 * D);
    await runEscalationOnce();
    assert.equal((await prisma.case.findUnique({ where: { id: caseId } })).escalation_level, 2, "no escalation once someone has it");
  });

  await t.test("administrators see who was alerted and what came of it; responders don't", async () => {
    const r = await fn("caseAlertRecipients", tok.admin, { case_id: caseId });
    assert.equal(r.status, 200);
    const mine = r.json.recipients.find((x) => x.name === onDuty.email || x.reason);
    assert.ok(mine?.reason.startsWith("I was attending another case"));
    assert.ok(r.json.recipients.some((x) => x.outcome === "claimed"));
    assert.equal((await fn("caseAlertRecipients", tok.onDuty, { case_id: caseId })).status, 403);
  });

  await t.test("releasing a case needs a reason and starts a new round at once", async () => {
    assert.equal((await fn("releaseCase", tok.onDuty, { case_id: caseId, reason: "I need to go to another emergency" })).status, 403, "only the person who has it, or an administrator");
    assert.equal((await fn("releaseCase", tok.offDuty, { case_id: caseId, reason: "busy" })).status, 400);
    const r = await fn("releaseCase", tok.offDuty, { case_id: caseId, reason: "My vehicle broke down on the way" });
    assert.equal(r.status, 200);
    const c = await prisma.case.findUnique({ where: { id: caseId } });
    assert.equal(c.assigned_responder, null);
    assert.equal(c.claim_round, 1);
    assert.equal(c.escalation_level, 0);
    assert.equal((await prisma.panicAlert.findUnique({ where: { id: alertId } })).status, "triggered", "shows as a live alert again");
    assert.ok(await rowOf(caseId, onDuty, 1), "the department is alerted again in the new round");
    assert.ok((await prisma.caseUpdate.findFirst({ where: { case_id: caseId, update_type: "assignment", new_value: null } })).note.includes("vehicle broke down"));
  });

  await t.test("a survivor can't change the claim clock on their own case", async () => {
    await http("PUT", `/entities/Case/${caseId}`, { body: { escalation_level: 3, claim_round: 9 }, headers: as(tok.survivor) });
    const c = await prisma.case.findUnique({ where: { id: caseId } });
    assert.equal(c.escalation_level, 0);
    assert.equal(c.claim_round, 1);
  });
});
