# BEKA public website

The TanStack Start website serves BEKA's public information and legal pages. Routes live in `src/routes/`. The router generates `src/routeTree.gen.ts`.

From the project root run `npm --prefix landing ci`, then `npm run dev:landing`. Open http://localhost:3000.

For production run `npm --prefix landing run build`, then `npm run start:landing`. Keep both `landing/dist/client` and `landing/dist/server` available to the Node process. Place the server behind your HTTPS reverse proxy. Set `HOST` and `PORT` in the service environment to override the defaults of `0.0.0.0` and `3000`.
