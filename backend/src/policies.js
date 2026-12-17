// Access-control policy per entity.
//
// create: who may create via the generic API ('auth' | 'staff' | 'admin' | 'none')
// read  : 'public' | 'auth' | 'own' | 'staff+own' | 'staff' | 'admin' | 'super' | 'none'
//         'none' = never through the generic API (server functions only)
// write : who may update/delete ('own' | 'staff+own' | 'admin' | 'none')
// scope : optional special scoping ('case' | 'caseLinked' | 'evidence')
// staffOnlyFields: fields only staff (admin/responder) may set.
// hidden: fields stripped from every response.
// force : fields the SERVER sets on create (clients cannot choose them).

export const STAFF_ROLES = ["super_admin", "admin", "responder"];

export const policies = {
  AccessCode: { create: "admin", read: "admin", write: "admin" },
  AuditLog: { create: "none", read: "super", write: "none" }, // written by the server only; only a super admin can read it
  Department: { create: "super", read: "staff", write: "super" },
  Case: {
    create: "auth", read: "staff+own", write: "staff+own", scope: "case",
    ownerFields: ["created_by", "reporter_email"],
    staffOnlyFields: [
      "status", "assigned_responder", "assigned_responder_name", "assigned_unit_id", "assigned_unit_name",
      "resolution_notes", "resolved_at", "acknowledged_at", "acknowledged_by", "dispatched_at",
      "escalation_count", "risk_level", "report_source", "case_id", "client_idempotency_key", "ai_summary",
      "unclaimed_since", "escalation_level", "claim_round", "area_id", "station_id", "station_distance_km",
    ],
  },
  CaseUpdate: { create: "staff", read: "staff+own", write: "staff+own", scope: "caseLinked" },
  EmergencyContact: { create: "auth", read: "own", write: "own", staffOnlyFields: ["user_id"], force: (u) => ({ user_id: u.id }) },
  EvidenceVault: { create: "auth", read: "staff+own", write: "own", scope: "evidence" },
  IncidentLog: { create: "auth", read: "own", write: "own" }, // private survivor notes; not visible to staff
  Message: {
    create: "auth", read: "staff+own", write: "own", scope: "caseLinked",
    force: (u) => ({ sender_name: u.full_name || u.email, sender_role: u.role === "admin" || u.role === "super_admin" ? "admin" : u.role === "responder" ? "responder" : "survivor" }),
  },
  Notification: { create: "staff", read: "own", write: "own", ownerFields: ["recipient_email"] },
  OtpVerification: { create: "none", read: "none", write: "none" },
  PanicAlert: { create: "none", read: "staff+own", write: "staff", scope: "alert", ownerFields: ["created_by"] },
  Resource: { create: "admin", read: "public", write: "admin" },
  ResponseUnit: { create: "admin", read: "public", write: "admin" },
  StaffMessage: {
    create: "staff", read: "staff", write: "own",
    force: (u) => ({ sender_name: u.full_name || u.email, sender_role: u.role === "admin" || u.role === "super_admin" ? "admin" : "responder" }),
  },
  TwoFactorCode: { create: "none", read: "none", write: "none" },
  // Accounts are created, changed and suspended only through the audited server functions, never through this generic API.
  User: { create: "none", read: "admin", write: "none", hidden: ["password_hash", "google_id", "token_version"] },
  WhatsAppSession: { create: "none", read: "none", write: "none" },
  DeviceToken: { create: "none", read: "none", write: "none" },
};

// Fields nobody may send through the generic API.
// department_id is changed only by the audited transfer function, never by a plain update.
export const NEVER_CLIENT_SET = ["id", "created_date", "updated_date", "created_by", "department_id"];

export function isStaff(user) {
  return !!user && STAFF_ROLES.includes(user.role);
}
export function isAdmin(user) {
  return !!user && (user.role === "admin" || user.role === "super_admin");
}
export function isSuper(user) {
  return !!user && user.role === "super_admin";
}
