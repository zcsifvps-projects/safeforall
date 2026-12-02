// Role-based access control for BEKA.
//
//   survivor     : their own data only
//   responder    : works cases in their department (their own queue plus unassigned)
//   admin        : runs one department: its cases, its responders, its resources
//   super_admin  : the platform owner (for example police headquarters): creates departments and
//                  administrators, sees every case, reads the audit trail
//
// Rules that must always hold (they are enforced here and again in the routes):
//   * Nobody can create or change an account of the same or a higher role.
//   * Only a super admin can create an admin. An admin can only create responders.
//   * A department admin can only manage people and cases in their own department.
export const STAFF_ROLES = ["super_admin", "admin", "responder"];
export const isSuper = (u) => u?.role === "super_admin";
export const isStaffUser = (u) => !!u && STAFF_ROLES.includes(u.role);
export const isAdminUser = (u) => !!u && (u.role === "admin" || u.role === "super_admin");

// Which roles an actor may create and manage.
export function canManageRole(actor, targetRole) {
  if (!actor) return false;
  if (actor.role === "super_admin") return targetRole === "admin" || targetRole === "responder";
  if (actor.role === "admin") return targetRole === "responder";
  return false;
}
// May this actor manage this specific person?
export function canManageUser(actor, target) {
  if (!actor || !target || actor.id === target.id) return false;
  if (!canManageRole(actor, target.role)) return false;
  if (isSuper(actor)) return true;
  return !!actor.department_id && actor.department_id === target.department_id;
}

// Department filter applied to every staff read of cases.
// Staff with no department (for example, someone who joined with an access code) only see cases that
// nobody has routed yet. A super admin assigns them a department to give them a real queue.
export function caseDeptWhere(user) {
  if (isSuper(user)) return {};
  if (!user?.department_id) return { department_id: null };
  return { OR: [{ department_id: user.department_id }, { department_id: null }] };
}
export function caseInScope(user, c) {
  if (isSuper(user)) return true;
  if (!user?.department_id) return c.department_id == null;
  return c.department_id == null || c.department_id === user.department_id;
}
export async function caseIdsInScope(user, db) {
  const rows = await db.case.findMany({ where: caseDeptWhere(user), select: { id: true } });
  return rows.map((r) => r.id);
}

// Pick the department that should handle a new case. Falls back to the main GBV desk, then to none.
export async function routeDepartment(db, incidentType) {
  const byType = await db.department.findFirst({ where: { is_active: true, handles: { has: String(incidentType) } }, orderBy: { created_date: "asc" } });
  if (byType) return byType.id;
  const fallback = await db.department.findFirst({ where: { is_active: true, code: "VSU" } });
  return fallback?.id || null;
}

// What the signed-in person may do. The console uses this to show or hide features;
// the server never trusts it, it checks the role again on every request.
const BASE = { survivor: [], user: [] };
const RESPONDER = ["cases.read_dept", "cases.update_own", "alerts.acknowledge", "messages.send"];
const ADMIN = [...RESPONDER, "cases.assign", "cases.update_any_in_dept", "team.manage_responders", "resources.manage", "analytics.view_dept"];
const SUPER = [...ADMIN, "cases.read_all", "team.manage_admins", "departments.manage", "audit.read", "analytics.view_all"];
export const PERMISSIONS = { ...BASE, responder: RESPONDER, admin: ADMIN, super_admin: SUPER };
export const permissionsFor = (user) => PERMISSIONS[user?.role] || [];
