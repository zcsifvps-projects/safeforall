# BEKA · Safe4All

BEKA is a gender-based violence reporting and response platform for Zambia. A survivor can request emergency help, submit a report, manage trusted contacts, or share evidence. Staff use a departmental console to acknowledge alerts, assign cases, communicate with survivors and record progress.

**Release checkpoint · 3 December 2026.** This handover accompanies the application changes last confirmed on GitHub at `a2057eb`. The source is ready for final testing. The Android and iOS JavaScript bundles build. End-to-end checks on physical phones, live notification delivery and production deployment still need sign-off. The mobile configuration in this snapshot points to a temporary development tunnel.

[Repository](https://github.com/zcsifvps-projects/safeforall) · [Role rules](docs/RBAC.md) · [Mobile release notes](docs/STORE-SUBMISSION.md)

## Applications and entry points

| Application | Primary users | Local entry point | Deployment output |
| --- | --- | --- | --- |
| Native app | Survivors and signed-in response staff | Install an Android preview APK or run Expo from `mobile/` | EAS preview APK, Android production bundle or signed iOS build |
| Browser app and staff console | Survivors, responders, administrators | http://localhost:5173/beka/login or http://localhost:5173/console | Static `app/dist/` with client-side routing |
| API | Both clients | http://localhost:8080/health | Node process running `backend/src/index.js` |
| Public website | Visitors | http://localhost:3000 | Node SSR service serving `landing/dist/client` and `landing/dist/server` |

## Roles and features

| Role | Typical work | Access boundary |
| --- | --- | --- |
| Survivor | Trigger HELP, report an incident, view cases and messages, maintain contacts and evidence, find support resources | Personal records. The server uses the authenticated identity to authorize requests. |
| Responder | Acknowledge alerts, work the case queue, record status changes and message survivors | Department cases and unrouted cases, with action-specific checks on assignments. |
| Department administrator | Assign cases, manage responders and maintain resources | Can manage responders in their department. Staff without a department see the unrouted queue. |
| Super administrator | Manage departments and administrators, oversee cases across departments, read the audit trail | Platform-wide. The seed creates the initial super administrator. |

Public registration is for survivors. To set up staff, sign in to the console, open **People → Add person**, choose a permitted role and department, and send the setup invitation. Staff use the emailed setup code through **Forgot password** to choose their password. Administrator sign-in uses an emailed second factor by default. Test SMTP before handing over administrator access.

## Architecture and code map

The browser and native clients call the same Express API. Prisma connects the API to PostgreSQL. Evidence files and their ownership metadata live in a separate upload directory. The public website is a separate server-rendered application. The repository root manages `app` and `backend` as npm workspaces. Landing and mobile have their own lockfiles and installation steps.

| Path | Technology and responsibility | Start here when changing |
| --- | --- | --- |
| [app](app/README.md) | React, Vite, React Router, Tailwind | Routes in `src/App.jsx`, staff interface in `src/console/`, REST client in `src/api/client.js` |
| [mobile](mobile/README.md) | Expo SDK 54, React Native, Expo Router | Screens in `app/`, request and device logic in `src/`, native settings in `app.json`, build profiles in `eas.json` |
| [backend](backend/README.md) | Express, Prisma, PostgreSQL | HTTP handlers in `src/routes/`, entity authorization in `src/policies.js`, role and department rules in `src/lib/rbac.js` |
| [landing](landing/README.md) | TanStack Start, React, Vite, Hono | Public routes in `src/routes/`, operator/contact details in `src/lib/legal-config.ts`, production entry in `serve.mjs` |
| [Database schema](backend/prisma/schema.prisma) | Prisma models and database enums | Migrations in `backend/prisma/migrations/`; first-admin and department setup in `backend/prisma/seed.js` |
| [Upgrade notes](docs/UPGRADE.md) | Earlier department migration and smoke checks | Read when upgrading an older installation |
| [WhatsApp reference](docs/whatsapp-intake.md) | Archived intake conversation for future work | Incoming WhatsApp intake is disabled. The API returns HTTP 501. |

## Emergency workflow

1. **Activate or cancel.** Home requires a 2.5-second hold. Both Home and the in-app lock screen use the same countdown, three seconds by default or five in Settings. Cancelling before expiry ends the attempt before any API request or offline entry is created.
2. **Capture location.** Onboarding explains foreground permission. HELP reads the phone's existing permission and attempts a bounded GPS lookup. A missing fix produces null coordinates. Settings can request access later or open the phone's settings after permanent denial. Each emergency contact has a separate **My location / Alert only** choice.
3. **Submit once.** The mobile client posts the coordinates, capture time when available, silent flag and an idempotency key to `POST /functions/triggerEmergency`. Overlapping attempts share in-flight work. Network errors and server failures eligible for retry enter the device queue. Replay reuses the original key.
4. **Create the case.** The backend scopes the key to the authenticated user. A database transaction creates the panic alert, allocates the case reference and links the alert to the case. A repeated key can return the existing case ID. Staff acknowledgement is a separate action.
5. **Dispatch notifications.** After commit, the API uses the existing SMSala integration for active response units with on-call status `available` and the survivor's saved contacts. Unit SMS includes the case reference. Contacts receive coordinates only where their own sharing setting permits it. The API also creates staff notifications and attempts push for eligible registered devices. Mobile push registration is currently disabled.
6. **Confirm and track.** Mobile checks the returned success flag and case ID. Feedback distinguishes a confirmed case, delivery problems and a locally saved alert. Silent Mode uses quiet feedback. A confirmed case can start foreground location updates; background updates require separate OS permission. **I'm safe** stops tracking. The phone's SMS composer is never part of this flow.

**Where to debug it.** Begin in [mobile PANIC submission](mobile/src/panic.js), [countdown](mobile/src/usePanicCountdown.js), [offline queue](mobile/src/offlineQueue.js) or [location](mobile/src/location.js). Trace the same key to [the backend handler](backend/src/routes/functions.js) and [SMS transport](backend/src/lib/sms.js). The transaction ends before provider calls. A case can exist even if every notification channel fails. An idempotent replay can confirm that case without dispatching another SMS. Provider HTTP success does not establish handset receipt.

## Reports, dispatch and evidence

- **Incident reports.** `submitReport` validates the signed-in request, creates a case and routes it by incident type. Routing selects an active department handling the type, then falls back to VSU. The seed includes VSU, CYBER and CHILD. A department in the database does not imply a dedicated survivor intake screen.
- **Staff response.** Responders acknowledge alerts and update case status. Department administrators assign work. Case updates provide the case timeline; administrative actions also write audit records. The escalation loop periodically finds overdue unacknowledged cases. It runs inside the backend process. Review its concurrency assumptions before deploying multiple API replicas.
- **Evidence.** Uploads go through an authenticated multipart endpoint. Web and mobile clients can request a short-lived file link. File authorization uses the backend and ownership information. Back up the upload directory, including metadata, together with the database.
- **Optional AI.** Survivor chat and staff case-assistance handlers call server-configured providers. Missing credentials or unavailable providers can make these features unavailable. Emergency submission uses its own endpoint.

## Database guide

Use the Prisma schema and checked-in migration SQL for exact fields and constraints. The following names matter when tracing a support issue.

| Models | What to look for |
| --- | --- |
| `User`, `Department`, `AccessCode` | Account role, department membership, department routing rules and access codes. Enforce authorization on the API. |
| `PanicAlert`, `Case`, `CaseCounter` | The alert's `linked_case_id` identifies the database case. The human-facing reference is the case's `case_id`, e.g. `GBV-2026-0001`. The annual counter allocates references inside the transaction. |
| `CaseUpdate`, `Message`, `StaffMessage`, `AuditLog` | Case history, conversations and administrative audit events. Use the case record ID where an API requests the linked case. |
| `EmergencyContact`, `ResponseUnit` | Per-contact `notify_location`; unit `contact_phone`, `is_active` and `on_call_status` determine emergency SMS eligibility. |
| `EvidenceVault`, `IncidentLog`, `Resource` | Evidence metadata, incident notes and the support directory. Uploaded file bytes live on disk. |
| `Notification`, `DeviceToken`, `OtpVerification`, `TwoFactorCode` | In-app notices, push destinations and time-limited verification or setup records. |
| `WhatsAppSession` | Historical schema retained in the database. Inbound intake is disabled. |

## API entry points

Paths below are relative to the backend. The browser normally reaches them through `/api`. Protected routes require the bearer token. Configuration, input validation and role checks live in the named route modules.

| Route or group | Responsibility |
| --- | --- |
| `GET /health` | Process availability. A 200 response alone does not verify database, SMTP or SMS delivery. |
| `/auth/register`, `/auth/login`, `/auth/login-2fa`, `/auth/me` | Registration, sessions, administrator verification and profile access. Other account flows are in [auth routes](backend/src/routes/auth.js). |
| `/entities/:name` | Role-scoped list, filter, read and permitted mutations. See [entity handlers](backend/src/routes/entities.js). |
| `POST /functions/:name` | Business actions including `triggerEmergency`, `submitReport`, `acknowledgeAlert`, `updateLiveLocation`, `adminCreateStaff` and `adminAssignCase`. |
| `POST /integrations/upload`, `POST /integrations/file-link`, `GET /uploads/:file` | Upload, issue a protected link and serve evidence. See [integration routes](backend/src/routes/integrations.js). |

## Fresh installation

Use Node 22.13 or newer in the 22.x line, npm and PostgreSQL 16. In WSL keep the project under your Linux home directory. For an existing checkout, start in its root.

```bash
git clone https://github.com/zcsifvps-projects/safeforall.git ~/beka
cd ~/beka
npm ci
npm --prefix landing ci
npm --prefix mobile ci --legacy-peer-deps
cp -n backend/.env.example backend/.env
cp -n app/.env.example app/.env
```

1. Choose one database. For the established WSL setup, run `sudo service postgresql start`. If starting from scratch with Docker Compose, run `npm run db:up` from the root. Both approaches normally use local port 5432. Create the database and application user if using your own PostgreSQL installation.
2. Edit `backend/.env`. Set `DATABASE_URL` to the intended database, generate a fresh `JWT_SECRET`, and set the email and password of the operator who will own the first super-admin account. For WSL development set `NODE_ENV=development` and allow the actual local origins (e.g. `http://localhost:5173,http://localhost:3000`). The example file includes production-oriented defaults. Replace its placeholder values. Generate a signing secret locally with `openssl rand -hex 48`.
3. From the root, run the following commands against the selected database.

```bash
npm --workspace backend run prisma:generate
npm run db:deploy
npm run db:seed
```

The seed creates or promotes the configured super-admin account and upserts the departments. If that user already exists, the seed promotes it without resetting its password. Use the seed deliberately on first setup. The resource-directory seed is separate: `npm --workspace backend run db:seed:resources`. Verify directory contacts before public use.

For schema development, change `schema.prisma`, run `npm run db:migrate` against a development database, review the generated SQL, and commit the migration. For releases apply the reviewed history with `npm run db:deploy`. Back up an existing deployment before migrating it.

## Daily development and Android preview

Run these commands in separate WSL terminals. An existing installation can start here.

| Terminal | Command | Expected result |
| --- | --- | --- |
| 1 · API | `sudo service postgresql start`, then `cd ~/beka/backend && npm run dev` | `curl -fsS http://localhost:8080/health` returns JSON. |
| 2 · Web | `cd ~/beka/app && npm run dev` | Staff can sign in at http://localhost:5173/beka/login. |
| 3 · Phone tunnel | `cloudflared tunnel --url http://localhost:8080` | Copy the generated HTTPS address and keep the process running. |
| 4 · Android | `bash ~/beka/set-tunnel.sh https://YOUR-ADDRESS.trycloudflare.com` | The script updates `mobile/app.json` and reports whether the API is reachable. |

Once the tunnel is reachable, build from terminal 4:

```bash
cd ~/beka/mobile
EAS_SKIP_AUTO_FINGERPRINT=1 npx eas-cli@latest build -p android --profile preview
```

Use the project's Expo account and signing credentials. Answer **No** to the emulator installation question when testing on a phone. Download the resulting APK. In PowerShell, connect the phone with USB debugging enabled and run the following with the actual downloaded filename:

```powershell
cd "$env:USERPROFILE\Downloads\platform-tools-latest-windows\platform-tools"
.\adb devices
.\adb install -r "$env:USERPROFILE\Downloads\application-<new-build-id>.apk"
```

The API address is embedded in the APK. Restarting a quick tunnel can change its hostname and require a rebuild. For local website development, run `npm run dev:landing` in a separate terminal from the repository root.

## Configuration checklist

| Location | Setting | Meaning |
| --- | --- | --- |
| Backend | `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` | PostgreSQL connection, token signing secret and token lifetime. Production startup requires a signing secret of at least 32 characters. |
| Backend | `NODE_ENV`, `PORT`, `CORS_ORIGINS` | Set production mode and allowed browser origins. The API defaults to port 8080. |
| Initial seed | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Bootstrap the designated owner. The production seed requires a strong password of at least 12 characters. |
| Backend email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Registration, reset, setup and admin sign-in codes. Keep admin MFA enabled in production. |
| Backend SMS | `AFRICALA_API_TOKEN`, `SMS_SENDER_ID` | SMSala credentials and registered sender identity. The code defaults the sender to `AlaTech`. |
| Evidence | `UPLOAD_DIR`, `MAX_UPLOAD_BYTES`, `PUBLIC_UPLOAD_BASE` | Persistent storage path, size limit and URL prefix. The URL prefix must reach the protected Express handler. |
| Backend integrations | `ESCALATION_MINUTES`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `AI_ENABLED` | Escalation threshold and optional AI configuration. Review external data processing before enabling AI for real cases. |
| Browser build | `VITE_API_BASE_URL` | Defaults to `/api`. In development Vite proxies to the backend; the shell variable `BACKEND_URL` can override the dev target. |
| Native build | `expo.extra.apiUrl`, `expo.extra.eas.projectId` in `mobile/app.json` | Set the stable HTTPS API base and confirm the owning Expo project before a release build. |
| Landing process | `HOST`, `PORT` | Pass in the service environment. Defaults are `0.0.0.0` and `3000`. |

## Production deployment and recovery

1. **Prepare a release.** Record the source revision and intended database. Provision the operator's HTTPS domains, persistent PostgreSQL database, evidence volume and service credentials. Review the legal/contact content and replace development URLs. Rotate previously exposed credentials before using real accounts.
2. **Build the browser applications.** Install locked dependencies with `npm ci` and `npm --prefix landing ci`. Set the browser API base first, then run `npm run build`. Keep `app/dist` for the PWA and both `landing/dist/client` and `landing/dist/server` for the SSR site.
3. **Upgrade the API.** Back up PostgreSQL and the complete upload directory; verify a restore on an isolated system. Set the production environment, generate the Prisma client, then run `npm run db:deploy`. Start the API using `npm run start:backend`. Start landing with `npm run start:landing`. Run both under the operator's process manager. Keep a single escalation loop unless multi-instance behavior has been tested.
4. **Configure the reverse proxy.** Serve `app/dist` with an `index.html` fallback for `/beka/*` and `/console/*`. Forward `/api/` to Express with that prefix stripped. Forward `/uploads/` requests to Express so ownership or signed-link checks still run. Forward public website traffic to the landing Node service.
5. **Build native releases.** Replace the quick tunnel in `mobile/app.json` with the production API, e.g. `https://<app-host>/api` for the proxy layout above. From `mobile/` run `npx eas-cli@latest build -p android --profile production` or `npx eas-cli@latest build -p ios --profile production`. Test the signed artifacts internally before submitting them. The [store submission notes](docs/STORE-SUBMISSION.md) describe the remaining owner tasks.
6. **Verify and recover.** Check public HTTPS health, browser deep links, administrator MFA, case routing and authenticated evidence access. Retain the previous web artifacts, backend release and database backup. If a release fails, check schema compatibility before switching back. Restoring a database backup can discard cases created after the backup; reconcile incoming cases with the response team before a restore.

## Verification and troubleshooting

From the root, `npm --workspace backend test` runs the role-rule suite. From `backend/`, run `npx prisma validate` with a configured database URL. Run `npm run build` in the root for both web applications. From `mobile/`, run `npx expo export --platform android --platform ios` for native JavaScript bundle checks.

| Symptom or test | Expected behavior or first check |
| --- | --- |
| Phone cannot sign in, browser still works | Open the configured API's `/health` from the phone. Check for an expired tunnel, incorrect API prefix or an earlier APK. |
| Admin sign-in code never arrives | Verify SMTP delivery and sender configuration. API logs and the email provider distinguish a rejected request from mail delivery delay. |
| HELP cancelled during countdown | No request, queued event or case. Confirm with the web console before testing a complete activation. |
| Location denied | No repeated permission prompt during HELP. With connectivity the case can be created without coordinates. Check Settings → Safety → Enable location. |
| Repeated taps, timeout or reconnect | Verify one case for the original key and that an offline item leaves the queue after a confirmed response. Test account switching with pending items. Older queue entries and ordinary incident reports can lack an owner; resolve cross-account replay before using a shared device with real reports. |
| Case appears but no SMS arrives | Check the API token, sender ID, available active units, the survivor's contacts and provider response. Test actual receipt with designated numbers for both groups. Review log access and message-content redaction before enabling live alerts. |
| Evidence upload works but viewing fails | Check the protected upload route, URL prefix, authentication, persistent storage and file ownership metadata. |
| Staff queue appears empty | Check the account's department, case assignment and role. A departmentless staff member sees unrouted cases. |

**Release evidence still needed:** a signed device build using the intended API; a successful cancel and a complete alert on the physical phone; real SMS receipt; foreground/background tracking and stop behavior; offline account separation; an SMTP sign-in test; and an isolated restore of both database and evidence. Record the tested revision, device, environment and outcome without recording survivor identities or coordinates. Use consenting test recipients and a test response unit for delivery checks.

## Ownership transfer

| Asset | What the incoming maintainer needs | Acceptance check |
| --- | --- | --- |
| Repository | Access to `zcsifvps-projects/safeforall`, branch permissions and the deployed revision | Clone with the new maintainer's own account and build the same revision. |
| Hosting, DNS and TLS | Owner-controlled VPS/host, DNS zone, certificates, process definitions and restart procedure | Locate both Node services and confirm which host serves each public route. |
| PostgreSQL and uploads | Database role, migration history, backup access and evidence storage ownership | Restore into isolation and retrieve a test case and its authorized evidence. |
| Expo and stores | Expo project membership, existing package identifiers, Android signing arrangements, Apple team and store permissions | Produce an internal build under the owning accounts. Preserve the existing application identifiers for an update. |
| Email and SMS | Owner access to SMTP and SMSala accounts, verified sender, billing and delivery reporting | Receive an admin code and both PANIC messages using test recipients. |
| Support, legal and optional AI | Monitored contact inbox, approved operator details and content, provider accounts and an authorized operational contact | Confirm who handles incidents, outages, failed notifications and credential rotation. |

Keep credentials in the operator's secret store. Record ownership and recovery contacts there. Hand over a tested release revision, configuration key names, restore instructions and the final test record alongside this guide.
