# BEKA · Safe4All

BEKA supports gender-based violence reporting and response in Zambia. Survivors can submit reports, manage emergency contacts and store evidence. Staff use the response console to review alerts and manage cases.

| Component | Purpose | Local address |
| --- | --- | --- |
| [Web app](app/README.md) | Survivor PWA and staff console | http://localhost:5173 (staff use `/console`) |
| [Backend](backend/README.md) | Express API, Prisma and PostgreSQL | http://localhost:8080/health |
| [Landing page](landing/README.md) | Public information and legal pages | http://localhost:3000 |
| [Mobile](mobile/README.md) | Android and iOS client | Expo on a device or emulator |

## Run locally in WSL

Use Node.js 22.13 or newer in the 22.x release line, npm, and PostgreSQL 16. The included Compose service runs PostgreSQL on port 5432. If your existing database is already running, use its connection string and skip `npm run db:up`.

From the project root, install the web app and backend. The copy commands preserve any existing local settings.

```bash
cd ~/beka
npm ci
cp -n backend/.env.example backend/.env
cp -n app/.env.example app/.env
npm run db:up
```

Edit `backend/.env`. Set `DATABASE_URL` to the connection for your BEKA database (the Compose database, user and local password are in `docker-compose.yml`). Set `JWT_SECRET` to a random secret. For an initial staff account, set your own `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` before running the seed.

```bash
npm run db:deploy
npm run db:seed   # first-time setup
npm run dev:backend
```

In a second WSL terminal, run `cd ~/beka && npm run dev:app`. Open http://localhost:5173. To run the public website as well, use a third terminal in the project root and run `npm --prefix landing ci` followed by `npm run dev:landing`.

## Production

Install the root and landing dependencies, then run `npm run build` in the root. Serve `app/dist` with a fallback to `index.html` for client routes. Behind HTTPS, forward `/api/` to Express with the prefix stripped. Forward upload requests to Express for access checks. Keep the upload directory outside the public web root.

Set the backend production environment, apply migrations with `npm run db:deploy`, and start the API with `npm run start:backend`. Run the public site with `npm run start:landing` behind the reverse proxy. Configure a process manager to restart both services. See the mobile guide for device builds.
