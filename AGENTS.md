# SeaMaps — agent brief

## Product
SeaMaps helps ship crew plan shore leave. A crew member sets their next docking port and sees cafes, restaurants and things to do near it on a map, asks an AI assistant about them, and creates or joins groups to visit places together.

## Stack (do not change without asking)
- Monorepo: /client and /server, npm workspaces, TypeScript strict mode in both.
- Client: React 18, Vite, React Router, Tailwind CSS, react-leaflet + OpenStreetMap tiles.
- Server: Node 20, Express, Zod, jsonwebtoken, bcrypt, pg, express-rate-limit, cors, @google/genai.
- Database: Postgres (Neon). Plain SQL only: hand-written migration files in /server/migrations, queries through pg with parameterised placeholders ($1, $2). No ORM, no query builder, never string-concatenated SQL.
- Tests: server = Jest + Supertest; client = Vitest + React Testing Library (jsdom). CI: GitHub Actions runs both.
- Hosting: client on Vercel, server on Render, database on Neon.

## Data model
users(id, email unique, password_hash, name, vessel, role crew|admin, next_port_id nullable, created_at)
ports(id, name, country, lat, lng)
places(id, osm_id unique, port_id, name, category, lat, lng, address, opening_hours, fetched_at)
groups(id, port_id, owner_id, name, description, meetup_at, created_at)
group_members(group_id, user_id, joined_at) primary key (group_id, user_id)
group_places(group_id, place_id, added_by) primary key (group_id, place_id)

## Ports and next port
- Ports are a fixed list of 10, hard-coded with coordinates in server/src/db/seed-data/ports.ts and inserted by the seed script: Rotterdam, Singapore, Hamburg, Antwerp, Shanghai, Jebel Ali, Los Angeles, Piraeus, Mumbai, Santos. No external ports API.
- next_port_id is null after signup. The user picks it from a dropdown of these ports; the client saves it with PATCH /api/me { nextPortId }. Pages that need a port show an empty state until one is set.

## Places (OpenStreetMap via Overpass and LatLng)
- Places are loaded only by the seed script (npm run db:seed), never at request time and never by cron.
- Bars, attractions and supermarkets come from one Overpass request per port: nodes within 3 km, 25 s timeout, 2 s pause between ports, retry once on 429/504, descriptive User-Agent with a contact email.
- Restaurants and cafes come from the LatLng Free Places API using the server key in LATLNG_API_KEY: GET https://api.latlng.work/v1/places/nearby with lat, lon, radius 3000, category restaurant|cafe and limit 100, one request per category per port. Use the returned OSM id as osm_id; address and opening hours stay null.
- Upsert on osm_id. A port's places are refetched only if its newest fetched_at is older than 7 days, so re-running the seed is cheap.
- API requests read places from Postgres only.

## Auth
- Passwords: 8–72 characters (72 is bcrypt's limit), at least one letter and one number; not equal to the email. Hash with bcrypt cost 12.
- JWT signed with JWT_SECRET (HS256), expiry from JWT_EXPIRES_IN (default 7d), payload { sub, role }. No refresh token; on expiry the user logs in again.
- The JWT lives in an httpOnly `seamaps_session` cookie (Secure + SameSite=None when CLIENT_URL is https, SameSite=Lax for local http), so the browser sends it automatically with credentials. The client must use `credentials: 'include'`; the server never returns the token in a response body.
- requireAuth reads the cookie, verifies the JWT and sets req.user; requireRole(role) guards role-specific routes. Every route except /api/auth/* and /api/health requires a valid session.
- POST/PATCH/DELETE must send `Origin: CLIENT_URL` and a JSON Content-Type. A middleware rejects state-changing requests with a missing/mismatched Origin (403) or a non-JSON body (415); together with the cookie this is the CSRF defence.
- Auth routes are rate-limited to 10 requests per 15 minutes per IP.

## AI assistant
- One route: POST /api/chat, protected and rate-limited to 20 requests per user per hour.
- Request (validated with Zod): { message: string 1–500 chars, history: { role: 'user' | 'model', text: string }[] max 6, placeId?: number }.
- Response (validated with Zod before sending): { reply: string, places: { id: number, name: string, category: string }[] }. places holds only places that exist in the database and were referenced in the reply as [#n].
- Errors: 400 invalid input, 429 rate limit, 503 { error: 'Assistant unavailable, try again later' } on any Gemini or quota failure.
- The Gemini key is used only on the server; the model name comes from GEMINI_MODEL. The AI may only recommend places from the list the server gives it. Message content is never logged.

## Environment variables
server/.env.example:
DATABASE_URL=
TEST_DATABASE_URL=
JWT_SECRET=          # at least 32 random characters
JWT_EXPIRES_IN=7d
GEMINI_API_KEY=
GEMINI_MODEL=
CLIENT_URL=http://localhost:5173
PORT=4000
DEMO_PASSWORD=
LATLNG_API_KEY=      # LatLng server key, used only by the seed script
client/.env.example:
VITE_API_URL=http://localhost:4000
The server validates these at startup with Zod and exits with a clear message if one is missing.

## CORS
- Allow exactly one origin: CLIENT_URL (http://localhost:5173 in development, the Vercel URL in production). No wildcard. Credentials mode is enabled so the browser accepts the session cookie: Access-Control-Allow-Origin is set to CLIENT_URL with Access-Control-Allow-Credentials: true.

## Rules
- Secrets only in environment variables; keep both .env.example files up to date; never commit .env.
- Validate every request body and query with Zod; return 400 with field errors on failure.
- Errors go through one Express error handler that returns { error: string }.
- Group edit/delete is owner-only. A crew profile is visible only to users who share a group with that person. Never return password_hash, or another user's email.
- Every new page or component with logic gets at least one Vitest test; every new route gets Supertest coverage.
- Do not add dependencies outside this list without asking first.
- Keep functions small, name things plainly, and add a one-line comment only where the reason is not obvious.
- After each task: list the files changed and the commands to verify it.

## Phase 2: group chat (polling, no WebSockets)
- messages(id bigserial, group_id fk ON DELETE CASCADE, sender_id fk, body text CHECK length 1-1000, created_at timestamptz default now()); index (group_id, id).
- group_members.last_read_message_id bigint null. It only moves forward: UPDATE ... SET last_read_message_id = GREATEST(COALESCE(last_read_message_id, 0), $n).
- ports.timezone text not null (IANA). Seed values: Rotterdam Europe/Amsterdam, Singapore Asia/Singapore, Hamburg Europe/Berlin, Antwerp Europe/Brussels, Shanghai Asia/Shanghai, Jebel Ali Asia/Dubai, Los Angeles America/Los_Angeles, Piraeus Europe/Athens, Mumbai Asia/Kolkata, Santos America/Sao_Paulo.
- Meetup times are stored in UTC and shown in the port's timezone plus the device's.
- Only group members can read, send or mark messages (403 otherwise). Message bodies are plain text, never rendered as HTML, never logged.
- No WebSockets, no SSE, no push notifications.

Server work:
- migrations/002_chat.sql for the three changes above; update the seed with timezones and 10 demo messages in each demo group.
- GET /api/groups/:id/messages?after=&before=&limit= (limit default 50, max 100): with no cursor return the newest 50; after=<id> returns newer messages ascending; before=<id> returns older ones. Response: { messages: [{ id, senderId, senderName, body, createdAt }], readers: [{ userId, name, lastReadMessageId }], hasMore }.
- POST /api/groups/:id/messages { body } (trimmed, 1-1000 chars) -> 201 message. Rate limit 30 per minute per user.
- POST /api/groups/:id/read { lastMessageId } -> 204; the id must belong to this group.
- GET /api/me/groups -> every group I've joined across all ports: id, name, portName, portTimezone, meetupAt, memberCount, unreadCount (messages after my marker not sent by me), lastMessage { id, senderName, body cut to 80 chars, createdAt } or null. One SQL query, no N+1.
- Supertest: non-member 403 on all three chat routes; pagination with after/before; unread count excludes my own messages; marker never moves backwards; body over 1000 chars 400.

## Phase 3: next port from AIS
- A vessel's AIS destination decides the crew member's next port unless the member sets a manual override. Data comes from Open Waters AIS, the keyless GeoJSON endpoint GET https://ais.openwaters.io/v1/vessels?mmsi=..., which returns each vessel's last position, name, destination and ETA. Open Waters replaced AISStream after AISStream stopped issuing API keys.
- AIS is collected only by the scheduled GitHub Actions job, never by the web server and never at request time.
- vessels(mmsi text primary key CHECK mmsi is 9 digits, name, ais_destination_raw, ais_eta timestamptz, matched_port_id, ais_updated_at, last_lat, last_lng, last_sog, last_cog, last_heading, position_updated_at). port_aliases(port_id, alias) unique on alias; aliases are stored uppercase and trimmed. users.vessel_mmsi references vessels; users.next_port_id is the manual override; users.override_destination_raw stores the AIS destination at the time the override was set.
- Effective next port = manual override, else vessels.matched_port_id if ais_updated_at is within 72 hours, else null. The demo user (demo@seamaps.app) falls back to Rotterdam. One function, getEffectivePort(userId), is the single source of truth everywhere a user's port is needed; GET /api/me returns it as nextPortId.
- PATCH /api/me { nextPortId } records override_destination_raw from the user's vessel; setting nextPortId to null clears the override.
- When a vessel's AIS destination changes, clear next_port_id and override_destination_raw for that vessel's users whose override_destination_raw differs from the new value.
- migrations/003_ais.sql for the tables and columns above. The seed inserts a port alias set (port name uppercase plus UN/LOCODE: Rotterdam NLRTM, Singapore SGSIN, Hamburg DEHAM, Antwerp BEANR, Shanghai CNSHA, Jebel Ali AEJEA, Los Angeles USLAX, Piraeus GRPIR, Mumbai INBOM and INNSA, Santos BRSSZ) and vessels for DEMO_VESSEL_MMSIS, linked to the demo users.
- src/ais/matchDestination.ts: normalise (uppercase, trim, strip punctuation), exact alias match, multi-leg values like 'RTM>HAM' or 'NLRTM-DEHAM' use the first leg, return the port id or null.
- src/ais/parseEta.ts: AIS ETA month/day/hour/minute in UTC; values 0, 24 and 60 mean not available; assume the current year, and use next year when the date is more than 30 days in the past; return null when not available or invalid.
- src/jobs/aisSync.ts (npm run ais:sync -w server): load all vessel MMSIs and exit 0 when there are none; request Open Waters in batches of up to 10 MMSIs with a descriptive User-Agent; upsert name, raw destination, parsed ETA, matched port and ais_updated_at from the vessel's `seen` time, and store the latest lat/lng/sog/cog/heading in position_updated_at from the same `seen` time; no websocket and no listen window. Log only counts. The job reads DATABASE_URL and AIS_USER_AGENT from the environment directly and does not import the web server config.
- .github/workflows/ais-sync.yml: schedule '*/30 * * * *' plus workflow_dispatch; Node 20; npm ci; npm run ais:sync -w server; secret DATABASE_URL only; timeout-minutes 12.
- No new dependencies. Env vars: AIS_USER_AGENT (names the app, version and contact, required by the Open Waters User-Agent policy), DEMO_VESSEL_MMSIS (comma-separated). No AIS API key is needed.
- Open Waters GeoJSON field names: feature.geometry.coordinates is [lng, lat]; feature.properties carries mmsi, name, destination, eta ('MM-DD HH:MM' UTC or 'MM-DD'), sog, cog, optional heading, and seen (RFC 3339). Do not guess them.
- GET /api/me/ship returns { ship: { mmsi, name, lat, lng, sog, cog, heading, updatedAt } | null } for the crew member's linked vessel, or null before the first position report. The map page draws a dashed line from the port to the ship's last known position, shows one ship marker that moves when a new position arrives, fits the initial view to both the port and the ship, and offers a "Show ship" recenter action. Migration 004_ship_positions.sql adds the position columns.
- Jest: matchDestination (code, name, multi-leg, junk, blank), parseEta (normal, not available, December to January rollover), and openWaters/aisSync against a mocked fetch (parse position, static data, ETA string, missing geometry, invalid coordinates, MMSI batching, User-Agent).