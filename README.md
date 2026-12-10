# SeaMaps

SeaMaps helps ship crew plan shore leave. A crew member sets their next docking port, then sees cafes, restaurants and things to do near it on a map, asks an AI assistant about them, and creates or joins groups so the crew can visit places together.

**Live demo:** _https://seamaps.vercel.app_ (placeholder — replace with your Vercel URL)

**Demo login:** `demo@seamaps.app` / `seamaps123` (set by `DEMO_PASSWORD` when seeding)

## Screenshots

> Replace these placeholders with real captures once the app is deployed.

| Map and places | Place detail | Groups |
| --- | --- | --- |
| ![Map](docs/screenshots/map.png) | ![Place detail](docs/screenshots/place.png) | ![Groups](docs/screenshots/groups.png) |

| Home / next port | AI assistant |
| --- | --- |
| ![Home](docs/screenshots/home.png) | ![Assistant](docs/screenshots/chat.png) |

## Architecture

```mermaid
flowchart LR
  client["React client<br/>Vite · Vercel"] -->|"/api/* same-origin rewrite"| api["Express API<br/>Node · Render"]
  api -->|"SQL via pg"| db[("Postgres<br/>Neon")]
  api -->|"prompt + allowed places"| gemini["Google Gemini"]
  seed["Seed script<br/>npm run db:seed"] -->|"Overpass API"| overpass["OpenStreetMap / Overpass"]
  seed -->|"ports, places, demo data"| db
```

The Vercel deployment proxies `/api/*` to Render, so the browser only ever talks to
one origin. That keeps the session cookie first-party on the Vercel domain and avoids
cross-site cookie problems.

## Local setup

Prerequisites: Node.js 20.12+, npm, and a PostgreSQL 16 database (local or Neon).

```bash
# 1. Install workspace dependencies
npm install

# 2. Create the databases (skip if you use Neon)
createdb seamaps
createdb seamaps_test

# 3. Configure environment variables
cp server/.env.example server/.env
cp client/.env.example client/.env
# edit server/.env with DATABASE_URL, JWT_SECRET, GEMINI_* and DEMO_PASSWORD

# 4. Create the schema and load demo data
npm run db:migrate
npm run db:seed

# 5. Run the API and the client together
npm run dev
```

The API listens on `http://localhost:4000` and the client on `http://localhost:5173`.
Vite proxies `/api` to the API during development, so the client uses same-origin
relative URLs in every environment.

## Environment variables

### Server (`server/.env`)

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. SSL is enabled automatically for non-local hosts (Neon). |
| `TEST_DATABASE_URL` | tests | Separate database used by Jest. |
| `JWT_SECRET` | yes | At least 32 random characters. |
| `JWT_EXPIRES_IN` | no | Session lifetime, default `7d`. |
| `GEMINI_API_KEY` | yes | Used only on the server. |
| `GEMINI_MODEL` | yes | For example `gemini-2.0-flash`. |
| `CLIENT_URL` | yes | Exact client origin. Drives CORS, the session cookie's `SameSite`/`Secure`, and the CSRF origin check. |
| `PORT` | no | Defaults to `4000`. Render injects its own port. |
| `DEMO_PASSWORD` | seed only | Password for the demo users; 8–72 characters with a letter and a number. |

### Client (`client/.env`)

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_DEMO_PASSWORD` | no | Password used by the "Try the demo account" button; defaults to `seamaps123`. Keep it in sync with `DEMO_PASSWORD`. |

## API routes

All routes except `/api/health` and `/api/auth/*` require the `seamaps_session` cookie.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | public | Liveness check. |
| `POST` | `/api/auth/signup` | public | Create an account and set the session cookie. |
| `POST` | `/api/auth/login` | public | Log in and set the session cookie. |
| `POST` | `/api/auth/logout` | public | Clear the session cookie. |
| `GET` | `/api/me` | session | Current user. |
| `PATCH` | `/api/me` | session | Update name, vessel or `nextPortId`. |
| `GET` | `/api/ports` | session | The fixed list of ports. |
| `GET` | `/api/places` | session | Places near a port (`portId`, optional `category`, `lat`/`lng`, `limit`). |
| `GET` | `/api/places/:id` | session | A single place. |
| `GET` | `/api/crew/:id` | session | A crew profile, visible only to yourself or people who share a group. |
| `GET` | `/api/groups` | session | Groups at a port (`portId`). |
| `POST` | `/api/groups` | session | Create a group (creator becomes owner and member). |
| `GET` | `/api/groups/:id` | session | Group details, members and planned places. |
| `PATCH` | `/api/groups/:id` | owner | Edit a group. |
| `DELETE` | `/api/groups/:id` | owner | Delete a group. |
| `POST` | `/api/groups/:id/members` | session | Join a group. |
| `DELETE` | `/api/groups/:id/members` | session | Leave a group (the owner cannot leave). |
| `POST` | `/api/groups/:id/places` | member | Add a place at the group's port. |
| `POST` | `/api/chat` | session, rate-limited | Ask the AI assistant (20 requests per user per hour). |

## Tests

```bash
npm test          # server (Jest + Supertest) then client (Vitest + RTL)
npm run test -w server
npm run test -w client
```

Other useful scripts: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format`.

## Deployment

The provided configs assume three providers:

- **Neon** hosts Postgres.
- **Render** hosts the Express API (`server/render.yaml`).
- **Vercel** hosts the React client (`client/vercel.json`).

### Manual steps

**Neon**

1. Create a project and database (for example `seamaps`).
2. Copy the pooled connection string; append `?sslmode=require` if it is not already present.
3. Do not run migrations by hand — Render runs `npm run db:migrate:prod` before each start.

**Render**

1. Create a Blueprint and point the **Blueprint Path** to `server/render.yaml`.
2. Set the branch to `main` and **do not** enable auto-deploy (CI triggers deploys).
3. Fill in every `sync: false` secret in the dashboard:
   `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `GEMINI_API_KEY`, `GEMINI_MODEL`,
   `CLIENT_URL` (the Vercel URL) and `DEMO_PASSWORD`.
4. Copy the deploy hook URL and store it as the `RENDER_DEPLOY_HOOK_URL` GitHub secret.
5. After the first successful deploy, open a Render shell and run `npm run db:seed -w server` once
   (needs outbound access to Overpass).
6. Confirm `https://<service>.onrender.com/api/health` returns `{ "ok": true }`.

**Vercel**

1. Import the repo and set **Root Directory** to `client` (Vercel detects the npm workspace).
2. Build command `npm run build`, output directory `dist`.
3. Add the client environment variable `VITE_DEMO_PASSWORD` (must match `DEMO_PASSWORD`).
4. In `client/vercel.json`, replace `https://seamaps-api.onrender.com` with your real Render URL.
5. Deploy, then set Render's `CLIENT_URL` to the final `https://<project>.vercel.app` origin and redeploy.
6. Confirm the session cookie: log in, then in DevTools → Application → Cookies the
   `seamaps_session` cookie is stored for the Vercel domain (the `/api/*` rewrite makes it first-party).

## Design decisions

- **Raw SQL over an ORM.** Queries are hand-written with parameterised `pg` placeholders and
  migrations are plain `.sql` files. It keeps the data layer explicit and easy to audit, and
  avoids an abstraction that would hide the SQL this app actually depends on.
- **Grounded AI.** The assistant can only recommend places the server passes it, and only places
  that exist in the database are returned. References are rendered as links into the app, and
  out-of-range references fail closed, so the model cannot invent venues or URLs. Message content
  is never logged.
- **OpenStreetMap over Google Maps.** Places come from Overpass and tiles from OSM. There is no
  API key or per-request billing for map data, and the fair-use terms fit a small crew-planning app.
- **Single-instance rate limiting.** Auth and chat limits use `express-rate-limit`'s in-memory
  store, which is per server instance and resets on restart. That fits one Render instance; a
  scaled deployment would need a shared store such as Redis.

## What I'd build next

- **Expo app** so crew can plan on a phone while ashore.
- **Real-time group chat** for coordinating meetups as plans change.
- **Push notifications** for group invites, meetup reminders and new places added near the port.
