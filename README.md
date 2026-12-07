# MonkeyTypeComptitive

A competitive typing arena inspired by Monkeytype, with solo practice and a separate online match service.

## Current implementation

- Responsive dark typing interface and local solo practice
- 15, 30, and 60 second solo tests
- WPM, accuracy, errors, and progress calculations
- Player registration and sign-in with bcrypt password hashing
- JWT-authenticated Socket.IO connections
- Live 1v1, 2v2 team, and race matchmaking
- Server-calculated typing progress and match results
- PostgreSQL persistence for players, ratings, and completed matches
- Separate ranked and casual queues, including 2v2 team queues
- 2v2 teams type the same passage independently; team points and WPM are summed from both teammates, with individual accuracy and WPM retained
- Ranked 2v2 applies the same team rating change to both teammates; casual 2v2 never changes ratings
- Race lobbies collect up to eight players for a short join window; 1v1 duels pair immediately; 2v2 matches start when four players are queued
- Persistent Elo-style rating changes after ranked matches (new accounts start at 1000)
- Global leaderboard ordered by competitive rating

Season progression, reconnect recovery, email verification, rate limiting, and production anti-cheat are not implemented yet. Online matchmaking requires the backend and PostgreSQL to be running; it is not simulated.

## Requirements

- Node.js 20+
- PostgreSQL 14+
- npm

## Run locally

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Create a PostgreSQL database named `monkeytypecompetitive`.

3. Apply the database schema:

   ```bash
   psql "postgresql://USER:PASSWORD@localhost:5432/monkeytypecompetitive" -f server/schema.sql
   ```

4. Copy `server/.env.example` to `server/.env`. Set `DATABASE_URL` and replace `JWT_SECRET` with a long random secret.

5. In terminal one, start the API and Socket.IO server:

   ```bash
   npm run dev:server
   ```

6. In terminal two, start the frontend:

   ```bash
   npm run dev
   ```

7. Open http://localhost:5173.

The frontend connects to `http://localhost:3001` by default. To use another backend URL, create a root `.env.local` with:

```env
VITE_SERVER_URL=https://your-api-host.example
```

## Backend endpoints

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/leaderboard`

See [server/README.md](server/README.md) for the Socket.IO event protocol and deployment notes.

## Deployment architecture

- Frontend: Vercel
- Persistent API and WebSocket server: Render
- Database: Supabase PostgreSQL

Set these production environment variables before testing online features:

- Vercel: `VITE_SERVER_URL` = the Render service base URL, such as `https://your-service.onrender.com` (no `/api` path).
- Render: `CLIENT_ORIGIN` = the exact Vercel production origin, such as `https://your-project.vercel.app` (no path; add additional preview/custom origins as comma-separated values if needed).
- Render: `DATABASE_URL`, `JWT_SECRET`, and `PGSSL=true` for the Supabase Session Pooler connection.

After changing Vercel environment variables, redeploy the frontend because Vite embeds `VITE_` variables at build time. After changing Render variables, restart/redeploy the backend. Check `https://YOUR-RENDER-URL/api/health`; it should return `{"status":"ok","database":"connected"}`. Do not deploy the Socket.IO server as a short-lived serverless function.