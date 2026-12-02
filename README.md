# BEKA — GBV emergency response platform (Zambia)

```
beka/
├── backend/   API server — Node + Express + Prisma + Postgres (auth, panic, cases, evidence, AI assistant, push)
├── app/       Web — admin/responder console (and the old survivor web app) — React + Vite
├── mobile/    The real Android + iOS app for survivors (and responders) — React Native + Expo
├── landing/   Public website + "Get BEKA" download page — TanStack Start
├── docker-compose.yml   local Postgres
└── package.json         workspace scripts (app + backend)
```

Survivors use **mobile/**. Staff use the **admin console in app/** (and can use mobile for push alerts).

---

## 1. Run it locally on WSL (Ubuntu)

Work from your WSL home folder, not `/mnt/c` (it is much faster and avoids file-permission problems):

```bash
cp -r /mnt/c/Users/HP/Downloads/beka-fixed/beka ~/beka && cd ~/beka
node -v          # need 20 or higher. If lower:  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash   (reopen terminal)  then:  nvm install 22
```

**Database** — pick ONE:
```bash
# A) Docker Desktop with WSL integration turned on
docker compose up -d db

# B) Postgres installed inside WSL
sudo apt update && sudo apt install -y postgresql
sudo service postgresql start
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'postgres';"
sudo -u postgres psql -c "CREATE DATABASE beka;"
```

**Install, configure, migrate, seed**
```bash
npm install                                  # installs app + backend (workspaces); generates the Prisma client

cat > backend/.env <<EOF
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/beka"
JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
NODE_ENV=development
PORT=8080
ADMIN_MFA=off
SEED_ADMIN_EMAIL=admin@beka.local
SEED_ADMIN_PASSWORD=Admin-Test-12345
GEMINI_API_KEY=
GROQ_API_KEY=
EOF

cd backend
npx prisma migrate deploy                    # creates all tables
npm run db:seed                              # creates the admin account
```
Optional AI keys (the assistant works once at least one is filled in):
Gemini → https://aistudio.google.com/apikey · Groq (backup) → https://console.groq.com/keys

**Start everything** (two terminals)
```bash
# terminal 1
cd ~/beka/backend && npm run dev             # http://localhost:8080/health should say ok

# terminal 2
cd ~/beka/app && npm run dev                 # open http://localhost:5173 in your Windows browser
```
In dev there is no email/SMS: any verification / reset / staff-invite code is **printed in terminal 1** as `[dev] ... code for ...`.

## 2. What to test in the browser
1. Sign in as `admin@beka.local` / `Admin-Test-12345` → admin console with sidebar. Click each of the four dashboard cards (they must open Cases / Live Alert Map).
2. **Team & Access** → add a responder (copy the setup code from terminal 1) and generate a responder access code.
3. Private/incognito window → `/beka/register` → create a survivor (copy the code from terminal 1 if asked).
4. Survivor: **Ask BEKA** (centre button). With no AI keys it shows "assistant isn't available" + Report/Find help buttons (that is the correct fallback). With keys, chat normally, then type *"he is here and going to kill me"* → red safety box must appear.
5. Survivor: add an emergency contact, hold the panic button on Home. In the admin window the alert appears; open the case, press **Summarise / Check risk / Draft reply** (needs AI keys), assign it, change status.
6. Survivor: Report an incident (try "hide my identity") → admin sees the case without the person's name/email.

## 3. Test the mobile app on your phone (build the APK)

A phone cannot reach `localhost` inside WSL, so give it a public **https** address for your local backend:
```bash
# one-time install of the tunnel tool
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cf.deb && sudo dpkg -i /tmp/cf.deb

# terminal 3 (leave running) — prints  https://something.trycloudflare.com
cloudflared tunnel --url http://localhost:8080
```
Put that URL (no trailing slash, no `/api`) in `mobile/app.json` → `expo.extra.apiUrl`. (For the live server use `https://app.safe4all.online/api`.)

```bash
cd ~/beka/mobile
npm install --legacy-peer-deps
npx eas-cli login                       # free account at expo.dev
npx eas-cli init                        # writes the project id into app.json — check extra.eas.projectId is filled
npx eas-cli build -p android --profile preview     # builds in Expo's cloud, ~15 min, no Android Studio needed
```
It prints a link + QR code. Open it **on the phone**, download the `.apk`, install (allow "install unknown apps").
If you restart the tunnel the address changes — update `apiUrl` and rebuild — so for repeated testing deploy the backend (section 4) and use its permanent URL.

Phone checklist: sign up → hold the red button (check the admin console) → lock the screen mid-alert (location should keep updating on the admin map) → aeroplane mode + panic (saves, opens SMS, sends when back online) → Ask BEKA (normal + scary message) → report with photo → statement PDF → app lock PIN → quick exit → sign in as a responder on a second phone and get the push.
Push notifications on Android need Firebase once — see `mobile/README.md`.

Publishing: `eas build -p android --profile production` then `eas submit -p android` (Google Play, $25); `eas build -p ios …` (App Store, $99). Store wording for background location is in `mobile/README.md`.

## 4. Production server (VPS)

Layout on the VPS: repo at `/var/www/beka`; pm2 `beka-backend` (`backend`, port 8090, reads `backend/.env`) and `beka-landing` (`landing`, `serve.mjs`, port 3600); nginx serves `app/dist` for app.safe4all.online and proxies `/api/` to the backend. Deploy = push from WSL, `git pull` on the VPS, rebuild what changed, `pm2 restart`.

**Deploying this security update — do in order:**
1. **Rotate secrets first** (the old backup contained live ones): `JWT_SECRET` (48+ random chars), Brevo SMTP key, SMS token, DB password.
2. `cd backend && npm install && npx prisma migrate deploy && npx prisma generate`
3. `node scripts/security-cleanup.js` — lists all staff (delete any you don't recognise), disables old access codes, signs everyone out.
4. `node scripts/relink-evidence.js` — lets survivors open photos uploaded before the update.
5. In `backend/.env`: `NODE_ENV=production`, `CORS_ORIGINS`, `GEMINI_API_KEY`, `GROQ_API_KEY`. Admins now sign in with an emailed code, so email must work (or set `ADMIN_MFA=off` temporarily).
6. nginx: `/api/` must **proxy** to the backend (add `proxy_read_timeout 60s;`). There must be **no** `location /uploads { alias … }` — evidence files are now login-protected by the backend.
7. `pm2 restart beka-backend`; rebuild `app` (`npm run build`) so nginx serves the new console.

## 5. Open items
- Real-device testing of the mobile app (nothing here has run on a phone).
- Lawyer review of the legal pages; real privacy-policy URL in the stores and consent text.
- Confirm Zambia data-protection hosting rules (sensitive data may have to stay in-country).
- Confirm `support@safe4all.zm` is monitored; confirm the SMSala delivery cause with a real test send.
- Case detail page is still long; a shorter summary-first layout would help.
- Disguised launcher icon is not built.
