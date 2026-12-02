# BEKA web app

The React PWA provides survivor reporting, emergency contacts and evidence storage. Staff use the response console at `/console`.

Follow the [root setup](../README.md#run-locally-in-wsl) to install and start the API. From the project root, run `npm run dev:app` and open http://localhost:5173.

Vite reads `app/.env` at build time. The default `VITE_API_BASE_URL=/api` uses the development proxy to reach http://localhost:8080. Set `BACKEND_URL` in the shell running Vite if the development backend listens elsewhere.

Build with `npm --workspace app run build`. Deploy `app/dist` using the routing and API proxy settings in the [production guide](../README.md#production).
