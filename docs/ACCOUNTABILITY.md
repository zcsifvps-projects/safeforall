# Accountability for emergency alerts

When a survivor presses HELP, BEKA records who was alerted, who opened the alert, who took it, and who let the deadline pass, and asks those people why. Code: `backend/src/lib/accountability.js`, `lib/escalation.js`, `routes/accountability.js`. Tests: `backend/test/accountability.test.js` (`npm run test:accountability`, needs `TEST_DATABASE_URL`).

## The claim deadline and escalation

An emergency is unclaimed while nobody is assigned to it. Every 10 minutes (`ESCALATION_MINUTES`, 10 unless set) it stays unclaimed, it escalates one level, up to 3:

| After | Who is alerted | How |
|---|---|---|
| at once | The nearest police station with an officer on duty, or the department if there isn't one (see ROUTING.md) | in the app and by push |
| 10 min | The whole department | in the app and by push |
| 20 min | The department's administrators and the super admins | also by SMS |
| 30 min | The super admins | also by SMS |

Each step is written on the case timeline. Ordinary reports (not emergencies) keep the single escalation after the same 10 minutes.

## Who is held responsible

Every staff member alerted about an emergency gets a record (`AlertRecipient`): whether they were on duty, when they were alerted, when they opened it, and the outcome:

- **claimed**: they took it (or an administrator assigned it to them)
- **taken_by_other**: someone else took it before their deadline passed
- **missed**: they were on duty, alerted at least 10 minutes earlier, and nobody had taken it when the deadline passed

Off-duty staff are alerted as backup but are never marked missed. Staff switch duty on and off with the On duty switch in the console header.

## Reasons

The next time someone who missed an alert opens the console, they are asked why: attending another case, didn't see it, no transport, outside their area, phone or network problem, or other (with a few words). They can answer later, but the question stays until answered. Administrators see each person's outcome and reason on the case, under **Who was alerted**.

## Giving a case back

Whoever has an emergency (or an administrator) can give it back with a reason of at least 10 characters. It goes straight back to the department as a live alert, a new claiming round starts with a fresh 10-minute clock, and the reason is kept on the case timeline. Transferring a case to another department, or suspending the person who had it, also starts a new round.

## Who sees what

- Staff see and answer only their own missed alerts.
- Department administrators see who was alerted for emergencies in their department; the super admin sees all.
- The records are protected by database rules: only the server writes them, staff read their own, and the super admin reads all.
