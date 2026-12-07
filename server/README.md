# MonkeyTypeComptitive match server

Node.js + Express + Socket.IO + PostgreSQL backend for accounts and live typing matches.

## Setup

1. Install Node.js 20 or newer and PostgreSQL.
2. From the repository root, run `npm install`.
3. Create a database named `monkeytypecompetitive`.
4. Apply the schema:

   ```bash
   psql "$DATABASE_URL" -f server/schema.sql
   ```

5. Copy `server/.env.example` to `server/.env` and set a strong random `JWT_SECRET` and your database URL.
6. Start the server from the repository root with `npm run dev:server`.

The API listens on port 3001 by default. Health check: `GET /api/health`.

## HTTP API

- `POST /api/auth/register` — JSON: `{ "username", "password" }`
- `POST /api/auth/login` — JSON: `{ "username", "password" }`
- `GET /api/leaderboard` — completed match statistics

Successful authentication returns a bearer token and public player profile. Registration and sign-in use username and password only. Passwords are bcrypt-hashed; raw passwords are never stored.

## Socket.IO protocol

Connect to the server with Socket.IO and pass the JWT as `auth: { token }` for accounts, or `auth: { guest: true }` for a temporary guest session.

Client to server:
- `queue:join` with `{ "mode": "race" | "duel" | "team", "ranked": true | false }`
- `queue:leave`
- `race:progress` with `{ "typed": "the complete text typed so far" }`

Server to client:
- `queue:joined`
- `queue:left`
- `queue:error`
- `match:found` with match id, prompt, mode, ranked flag, and players
- `match:started` after the server countdown
- `race:player-progress` with server-calculated WPM, accuracy, errors, and progress
- `race:player-left`
- `match:ended` with persisted standings and rating changes

For `team` mode, four players are balanced into two teams by rating; each player types independently, team points (correct characters) and WPM are summed, and both teammates receive the same ranked rating change. Casual team matches never change ratings. The server calculates scores from the passage and elapsed server time; it does not trust client-supplied WPM. Ranked and casual queues are separated. Ranked 1v1 matches update individual ratings; ranked 2v2 compares team-average ratings and applies one shared Elo-style change to both teammates. Ratings start at 1000; casual matches do not change rating. Queue state is currently in memory, so use a single server instance until a shared queue adapter is added. Reconnect recovery, rate limiting, email verification, and production anti-cheat are not implemented yet. A basic typing-burst ceiling is applied server-side.