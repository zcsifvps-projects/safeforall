# Analytics

Console → **Analytics** (administrators and super admins). It shows how many cases came in, how
many were taken and resolved, how quickly, and by whom. The numbers are broken down by area,
department, officer and incident type, with a chart per day (or per week for longer periods).

## Who sees what

| Role | Sees |
|---|---|
| Super admin | Every case. Can narrow the page to one department, or to cases not routed yet. |
| Department admin | Their department's cases and cases not routed yet, which is the same as their case list. Only their own staff are named; anyone else is counted as "Someone outside your team". |
| Responder, survivor | No access. |

The server enforces this (`backend/src/routes/analytics.js`). A department admin who asks for
another department gets their own numbers.

## What the numbers mean

| Word | Meaning |
|---|---|
| Received | Cases created in the period |
| Taken | Someone acknowledged the case, was assigned it, or claimed the alert |
| Resolved | The case is now resolved or closed |
| Waiting | Still open, and nobody has it |
| Time to take | Median minutes from the case arriving to someone first taking it |
| Time to resolve | Median hours from the case arriving to it being resolved |
| Missed alerts | An on-duty officer was alerted about an emergency, and the claim deadline (10 minutes) passed with nobody taking it (see ACCOUNTABILITY.md) |
| Off-duty backup | Alerts an officer received while off duty. These are never counted against them |

Days and weeks start at midnight Lusaka time. The longest period allowed is 366 days. A period
with more than 50,000 cases is cut short, and the page says so.

## Asking questions

When the server has an AI key set (`GEMINI_API_KEY` or `GROQ_API_KEY`, the same keys the case-page
helper uses), the page shows **Ask about these numbers**. An administrator can ask questions in
their own words, for example "How many cases in Mtendere last month were never taken?" or "Compare
this month with last month". Follow-up questions work too.

The AI never makes up numbers. Each question is answered in two steps:

1. **Plan:** the AI reads the question and chooses the period (up to two, for comparisons) and,
   if relevant, an area or department. The server checks each choice. A department admin can't
   pick another department, there are no future dates, and a period can be at most a year.
   Anything not understood falls back to the last 30 days.
2. **Answer:** the server builds the same report as this page, limited to what that person may
   see, and the AI answers from it alone. It says which period it used and tells the person when
   the report doesn't cover the question.

The AI receives counts by department, area, incident type and day, plus officer names with their
numbers (agreed December 2026). It never receives survivor names, contact details, case
descriptions, case numbers or locations. Questions are recorded in the audit log
(`ask_analytics`). Each person can ask up to 60 questions an hour. Answers are in English.

Code: `backend/src/lib/analyticsAssistant.js` (plan checks, what is sent, prompts; unit-tested)
and `askAnalytics` in `backend/src/routes/analytics.js`.

## Areas

Console → **Areas** (super admin). An area is a compound or township, such as Mtendere or
Kalingalinga. It has a centre point and a radius.

Each case is counted in one area:

1. The area an officer chose on the case page (**Area** in the case details). The change is
   recorded on the case timeline and in the audit log.
2. Otherwise, the area its location falls in. If two areas overlap, the area whose centre is
   nearer wins.
3. Otherwise, **Area not known**. This covers cases with no location, or a location outside
   every area.

Rule 2 is worked out each time the page loads, so changing an area's centre or radius re-groups
past cases straight away. An area that is switched off no longer matches locations, and
officers can't choose it. Cases where an officer already chose it still count there.

To get an area's centre: in Google Maps, right-click the middle of the area and click the
numbers at the top of the menu. That copies them in the form the console expects
(`-15.402, 28.355`).

## For developers

- `backend/src/lib/analytics.js`: `summarize()` turns records into the report. It is a plain
  function with no database access, so it is unit-tested (`npm run test:analytics`).
- `backend/src/lib/analyticsLoad.js`: reads what the caller may see. Both the page and the
  assistant use it, so they always show the same numbers.
- `backend/src/lib/areas.js`: area matching and input checks.
- `backend/src/routes/analytics.js` provides `analyticsReport`, `listAreas`, `saveArea`,
  `setCaseArea` and `caseArea`.
- Migration `20261218000000_analytics_areas` adds the `Area` table (database rules: staff
  read, only the server writes), `Case.area_id`, and an index on `Case.created_date`.
  `area_id` is a staff-only field, so survivors can't set it.
- API tests: `npm run test:analytics-api` (needs `TEST_DATABASE_URL`). These are also part of
  `npm run test:security`.
