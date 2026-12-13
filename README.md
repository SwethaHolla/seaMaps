# SeaMaps

SeaMaps helps ship crew plan shore leave. A crew member sets their next docking port, then sees cafes, restaurants and things to do around both the port and the nearby city on a map, checks the ship's AIS position and nearby vessels, and creates or joins groups so the crew can visit places together.

**Live demo:** _https://seamaps-six.vercel.app_ (set this to your final Vercel URL)

**Demo login:** `demo@seamaps.app` / `seamaps123` (set by `DEMO_PASSWORD` when seeding)

## Screenshots

| Map and places                               | Groups                                 |
| -------------------------------------------- | -------------------------------------- |
| ![Map and places](docs/screenshots/maps.png) | ![Groups](docs/screenshots/groups.png) |

| Home / next port                   | My groups                                   |
| ---------------------------------- | ------------------------------------------- |
| ![Home](docs/screenshots/home.png) | ![My groups](docs/screenshots/myGroups.png) |

| Profile                                  |
| ---------------------------------------- |
| ![Profile](docs/screenshots/profile.png) |

## Features

- **Next port.** The fixed list of 10 ports (Rotterdam, Singapore, Hamburg, Antwerp, Shanghai, Jebel Ali, Los Angeles, Piraeus, Mumbai, Santos) is picked with one shared autocomplete. The next port comes from the ship's AIS destination unless the crew member sets a manual override; the demo user falls back to Rotterdam.
- **Places near the port and city.** Each port is searched around its berth and its nearby city centre. Bars, attractions and supermarkets come from OpenStreetMap via Overpass; cafes from the LatLng Places API; restaurants from Google Places API (New) with a LatLng fallback. Results are stored in Postgres and read from there at request time.
- **On-demand refresh.** "Find more places" refetches cafes and restaurants for the current port and city (10 per user per hour) without waiting for a reseed. Every place links out to Google Maps for reviews and directions.
- **Map.** Port and place markers with a category filter, fit-to-port-and-places, "Locate me", nearby vessels within about 15 km, the ship's last AIS position with a dashed line from the port, "Center on ship", and an MMSI box to look up any 9-digit vessel.
- **Groups.** Create, join and leave groups at a port, plan places together, and chat with polling (no WebSockets). Unread badges, read receipts and meetup times shown in both the port's timezone and the device's.
- **Sessions and safety.** httpOnly cookie sessions, origin + JSON checks on state-changing requests, role-guarded group edits, private crew profiles, and rate limits on auth, refresh and messaging.

## Architecture

```mermaid
flowchart LR
  client["React client<br/>Vite · Vercel"] -->|"/api/* same-origin rewrite"| api["Express API<br/>Node"]
  api -->|"SQL via pg"| db[("Postgres<br/>Neon")]
  seed["Seed script<br/>npm run db:seed"] -->|"bars, attractions, supermarkets"| overpass["OpenStreetMap / Overpass"]
  seed -->|"cafes"| latlng["LatLng Places API"]
  seed -->|"restaurants"| google["Google Places API (New)"]
  seed -->|"ports, places, demo data"| db
  ais["Scheduled AIS job<br/>GitHub Actions"] -->|"positions and destinations"| openwaters["Open Waters AIS"]
  ais -->|"tracked vessels + port snapshots"| db
```

The Vercel deployment proxies `/api/*` to the API, so the browser only ever talks to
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
# edit server/.env (see the list below and server/.env.example)

# 4. Create the schema and load demo data
npm run db:migrate
npm run db:seed

# 5. Run the API and the client together
npm run dev
```

The API listens on `http://localhost:4000` and the client on `http://localhost:5173`.
Vite proxies `/api` to the API during development, so the client uses same-origin
relative URLs in every environment.

The seed loads places only when a port's newest data is older than 7 days. To force a
refetch, age the rows first (`UPDATE places SET fetched_at = now() - interval '8 days';`)
or use "Find more places" in the app.

## Environment variables

`server/.env.example` lists everything the server reads at startup.

### Server (`server/.env`)

| Variable                | Required  | Notes                                                                                                     |
| ----------------------- | --------- | --------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | yes       | Postgres connection string. SSL is enabled automatically for non-local hosts (Neon).                      |
| `TEST_DATABASE_URL`     | tests     | Separate database used by Jest.                                                                           |
| `JWT_SECRET`            | yes       | At least 32 random characters.                                                                            |
| `JWT_EXPIRES_IN`        | no        | Session lifetime, default `7d`.                                                                           |
| `CLIENT_URL`            | yes       | Exact client origin. Drives CORS, the session cookie's `SameSite`/`Secure`, and the CSRF origin check.    |
| `PORT`                  | no        | Defaults to `4000`.                                                                                       |
| `DEMO_PASSWORD`         | seed only | Password for the demo users; 8–72 characters with a letter and a number.                                  |
| `DEMO_VESSEL_MMSIS`     | no        | Comma-separated MMSIs linked to the demo crew members.                                                    |
| `LATLNG_API_KEY`        | yes       | LatLng server key, used for cafes, the restaurant fallback and the refresh endpoint.                      |
| `GOOGLE_PLACES_API_KEY` | no        | Uses Google Places API (New) for restaurants when set and enabled; otherwise LatLng restaurants are used. |
| `AIS_USER_AGENT`        | AIS job   | Names the app, version and contact for Open Waters requests.                                              |

### Client (`client/.env`)

| Variable             | Required | Notes                                                                                                               |
| -------------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| `VITE_DEMO_PASSWORD` | no       | Password used by the "Try the demo account" button; defaults to `seamaps123`. Keep it in sync with `DEMO_PASSWORD`. |

## API routes

All routes except `/api/health` and `/api/auth/*` require the `seamaps_session` cookie.

| Method   | Path                       | Auth                  | Purpose                                                                       |
| -------- | -------------------------- | --------------------- | ----------------------------------------------------------------------------- |
| `GET`    | `/api/health`              | public                | Liveness check.                                                               |
| `POST`   | `/api/auth/signup`         | public                | Create an account and set the session cookie.                                 |
| `POST`   | `/api/auth/login`          | public                | Log in and set the session cookie.                                            |
| `POST`   | `/api/auth/logout`         | public                | Clear the session cookie.                                                     |
| `GET`    | `/api/me`                  | session               | Current user, including the effective next port.                              |
| `PATCH`  | `/api/me`                  | session               | Update name, vessel, MMSI or the manual `nextPortId` override.                |
| `GET`    | `/api/me/groups`           | session               | Every group I've joined, with unread counts and last message.                 |
| `GET`    | `/api/me/ship`             | session               | The linked vessel's last AIS position.                                        |
| `GET`    | `/api/ports`               | session               | The fixed list of ports.                                                      |
| `GET`    | `/api/ports/:id/vessels`   | session               | Vessels seen near a port in the latest AIS snapshot.                          |
| `GET`    | `/api/places`              | session               | Places near a port (`portId`, optional `category`, `lat`/`lng`, `limit`).     |
| `POST`   | `/api/places/refresh`      | session, rate-limited | Refetch cafes and restaurants for a port and its city (10 per user per hour). |
| `GET`    | `/api/places/:id`          | session               | A single place.                                                               |
| `GET`    | `/api/vessels/:mmsi`       | session               | Last known position for any 9-digit MMSI.                                     |
| `GET`    | `/api/crew/:id`            | session               | A crew profile, visible only to yourself or people who share a group.         |
| `GET`    | `/api/groups`              | session               | Groups at a port (`portId`).                                                  |
| `POST`   | `/api/groups`              | session               | Create a group (creator becomes owner and member).                            |
| `GET`    | `/api/groups/:id`          | session               | Group details, members and planned places.                                    |
| `PATCH`  | `/api/groups/:id`          | owner                 | Edit a group.                                                                 |
| `DELETE` | `/api/groups/:id`          | owner                 | Delete a group.                                                               |
| `POST`   | `/api/groups/:id/members`  | session               | Join a group.                                                                 |
| `DELETE` | `/api/groups/:id/members`  | session               | Leave a group (the owner cannot leave).                                       |
| `POST`   | `/api/groups/:id/places`   | member                | Add a place at the group's port.                                              |
| `GET`    | `/api/groups/:id/messages` | member                | Page through group chat (`after`, `before`, `limit`).                         |
| `POST`   | `/api/groups/:id/messages` | member, rate-limited  | Send a message (1–1000 chars, 30 per minute).                                 |
| `POST`   | `/api/groups/:id/read`     | member                | Advance my read marker.                                                       |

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
   `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `DEMO_PASSWORD`,
   `LATLNG_API_KEY` and, optionally, `GOOGLE_PLACES_API_KEY`.
4. Copy the deploy hook URL and store it as the `RENDER_DEPLOY_HOOK_URL` GitHub secret.
5. After the first successful deploy, open a Render shell and run `npm run db:seed -w server` once
   (needs outbound access to Overpass and LatLng).
6. Confirm `https://<service>.onrender.com/api/health` returns `{ "ok": true }`.

**AIS sync**

The scheduled GitHub Actions workflow (`.github/workflows/ais-sync.yml`) runs every 30 minutes and
needs the `DATABASE_URL` and `AIS_USER_AGENT` secrets. It stores tracked vessel positions and the
nearby-vessel snapshots for each port.

**Vercel**

1. Import the repo and set **Root Directory** to `client` (Vercel detects the npm workspace).
2. Build command `npm run build`, output directory `dist`.
3. Add the client environment variable `VITE_DEMO_PASSWORD` (must match `DEMO_PASSWORD`).
4. In `client/vercel.json`, point the `/api/*` rewrite at your real API URL.
5. Deploy, then set the API's `CLIENT_URL` to the final `https://<project>.vercel.app` origin and redeploy.
6. Confirm the session cookie: log in, then in DevTools → Application → Cookies the
   `seamaps_session` cookie is stored for the Vercel domain (the `/api/*` rewrite makes it first-party).

## Design decisions

- **Raw SQL over an ORM.** Queries are hand-written with parameterised `pg` placeholders and
  migrations are plain `.sql` files. It keeps the data layer explicit and easy to audit, and
  avoids an abstraction that would hide the SQL this app actually depends on.
- **Places pre-fetched, not fetched at read time.** The seed and the rate-limited refresh endpoint
  fill Postgres around both the berth and the city centre, so map and list requests stay fast and
  do not depend on third-party uptime or quotas.
- **OpenStreetMap over Google Maps for the base data.** Places come from Overpass and tiles from
  OSM, with Google Places only for restaurants when a key is enabled. There is no per-request
  billing for map tiles, and the terms fit a small crew-planning app.
- **AIS is a scheduled job, not the web server.** Vessel positions and port snapshots are collected
  by GitHub Actions and read from Postgres, so the API never blocks on a third-party AIS call.
- **Cookie sessions with origin checks.** The JWT lives in an httpOnly cookie, and state-changing
  requests must come from `CLIENT_URL` with a JSON body, which together defend against CSRF.
- **Single-instance rate limiting.** Auth, refresh and messaging limits use `express-rate-limit`'s
  in-memory store, which is per server instance and resets on restart. That fits one API instance;
  a scaled deployment would need a shared store such as Redis.
