# BEKA access control (RBAC) and data safety (ACID)

## Roles

| Role | Who | Can do |
|---|---|---|
| **Survivor** | People using the app | Their own data only: alerts, reports, contacts, evidence, messages. |
| **Responder** | An officer or case worker | Works cases in **their department**: their own queue and unassigned cases. Updates status, writes to the survivor, takes alerts. |
| **Administrator** | Head of one department | Everything a responder can, for **their department**: assigns and transfers cases, creates and suspends **responders**, manages the Resources list. |
| **Super admin** | Platform owner (for example police headquarters) | Sees every department. Creates **departments** and **administrators**. Reads the **audit log**. |

Rules the server enforces on every request (`backend/src/lib/rbac.js`, `policies.js`, `routes/entities.js`, `routes/functions.js`):

1. Only a super admin can create an administrator. An administrator can only create responders.
2. Nobody can create, edit or suspend someone of the same or a higher role, or themselves.
3. Staff only see cases routed to their own department, plus cases nobody has routed yet.
   A staff member with no department sees only unrouted cases, so an account must be given a department to work.
4. Accounts, roles and departments cannot be changed through the generic API at all. Only the audited functions
   (`adminCreateStaff`, `adminUpdateStaff`, `adminSetSuspended`, `adminTransferCase`...) can.
5. The audit log can be read only by a super admin and written only by the server. Nobody can edit or delete it, including a super admin.

Departments start as **VSU** (gender-based violence desk), **CYBER** (online abuse) and **CHILD** (child protection).
A case goes to the department whose `handles` list contains its incident type, and falls back to VSU.

## ACID

Every change that touches more than one row runs in **one database transaction**, with its audit entry inside it:

* **Atomic:** a panic alert, its case and the link between them are saved together or not at all. Creating or suspending
  a person, assigning or transferring a case, and acknowledging an alert each commit as one unit, and the audit entry is
  part of it. If the audit row cannot be written, the change is rolled back.
* **Consistent:** foreign keys tie users and cases to departments. Roles, statuses and incident types are database enums.
  Case numbers come from one atomic counter per year (`CaseCounter`), so two cases can never share a reference.
* **Isolated:** conflicting edits use compare-and-set. Two admins assigning the same case at the same moment, or two
  responders taking the same alert, cannot both win: the second gets a clear "someone else just changed this" message.
* **Durable:** PostgreSQL commits to disk before the server answers. SMS and push messages are sent only **after** the
  commit, so a message can never announce a case that was not saved. Repeated alert requests are safe (idempotency key).

## Tests

* `npm --workspace backend test` checks the role matrix, department scoping and routing (9 tests).
* The migration was applied on a real PostgreSQL 16 from an empty database, and again over existing cases, and
  30 simultaneous case-number requests were checked for duplicates (none).
* Not yet covered by automated tests: the HTTP endpoints against a live database. Run through the checklist in
  `docs/UPGRADE.md` once on your own machine before going live.
