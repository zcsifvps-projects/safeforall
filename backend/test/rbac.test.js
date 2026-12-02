// Run with:  node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { canManageRole, canManageUser, caseDeptWhere, caseInScope, permissionsFor, routeDepartment, caseIdsInScope } from "../src/lib/rbac.js";

const sup = { id: "s", role: "super_admin", department_id: null };
const adminA = { id: "a", role: "admin", department_id: "A" };
const adminNone = { id: "n", role: "admin", department_id: null };
const respA = { id: "r", role: "responder", department_id: "A" };
const survivor = { id: "u", role: "survivor" };

test("only a super admin can create an administrator", () => {
  assert.equal(canManageRole(sup, "admin"), true);
  assert.equal(canManageRole(adminA, "admin"), false);
  assert.equal(canManageRole(respA, "admin"), false);
  assert.equal(canManageRole(survivor, "admin"), false);
});
test("an admin can create responders, a responder can create nobody", () => {
  assert.equal(canManageRole(adminA, "responder"), true);
  assert.equal(canManageRole(respA, "responder"), false);
});
test("nobody can create or manage a super admin", () => {
  for (const a of [sup, adminA, respA, survivor]) assert.equal(canManageRole(a, "super_admin"), false);
});
test("an admin manages only people in their own department", () => {
  assert.equal(canManageUser(adminA, { id: "x", role: "responder", department_id: "A" }), true);
  assert.equal(canManageUser(adminA, { id: "x", role: "responder", department_id: "B" }), false);
  assert.equal(canManageUser(adminA, { id: "x", role: "responder", department_id: null }), false);
  assert.equal(canManageUser(adminNone, { id: "x", role: "responder", department_id: null }), false);
});
test("nobody can manage themselves or a peer admin", () => {
  assert.equal(canManageUser(adminA, adminA), false);
  assert.equal(canManageUser(adminA, { id: "y", role: "admin", department_id: "A" }), false);
  assert.equal(canManageUser(sup, sup), false);
  assert.equal(canManageUser(sup, { id: "y", role: "admin", department_id: "B" }), true);
});
test("case visibility follows the department", () => {
  assert.deepEqual(caseDeptWhere(sup), {});
  assert.deepEqual(caseDeptWhere(adminA), { OR: [{ department_id: "A" }, { department_id: null }] });
  assert.deepEqual(caseDeptWhere(adminNone), { department_id: null });
  assert.equal(caseInScope(adminA, { department_id: "A" }), true);
  assert.equal(caseInScope(adminA, { department_id: "B" }), false);
  assert.equal(caseInScope(adminA, { department_id: null }), true);
  assert.equal(caseInScope(adminNone, { department_id: "A" }), false);
  assert.equal(caseInScope(sup, { department_id: "Z" }), true);
});
test("permissions grow with the role and survivors get none", () => {
  assert.deepEqual(permissionsFor(survivor), []);
  assert.ok(!permissionsFor(respA).includes("cases.assign"));
  assert.ok(permissionsFor(adminA).includes("cases.assign"));
  assert.ok(!permissionsFor(adminA).includes("team.manage_admins"));
  assert.ok(permissionsFor(sup).includes("team.manage_admins"));
  assert.ok(permissionsFor(sup).includes("audit.read"));
  assert.ok(!permissionsFor(adminA).includes("audit.read"));
});
test("routing picks the department that handles the incident, else the VSU", async () => {
  const depts = [{ id: "v", code: "VSU", handles: ["other"], is_active: true }, { id: "c", code: "CYBER", handles: ["online_abuse"], is_active: true }];
  const db = { department: { findFirst: async ({ where }) => depts.find((d) => d.is_active && (where.handles ? d.handles.includes(where.handles.has) : d.code === where.code)) || null } };
  assert.equal(await routeDepartment(db, "online_abuse"), "c");
  assert.equal(await routeDepartment(db, "stalking"), "v");
  assert.equal(await routeDepartment({ department: { findFirst: async () => null } }, "other"), null);
});
test("case ids in scope come from the department filter", async () => {
  let seen; const db = { case: { findMany: async (q) => { seen = q.where; return [{ id: "1" }, { id: "2" }]; } } };
  assert.deepEqual(await caseIdsInScope(adminA, db), ["1", "2"]);
  assert.deepEqual(seen, { OR: [{ department_id: "A" }, { department_id: null }] });
});
