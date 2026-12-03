# MonkeyTypeComptitive

A modern competitive typing arena inspired by Monkeytype.

## Current milestone

- Responsive dark typing interface
- Working solo typing test with 15, 30, and 60 second durations
- Live WPM, accuracy, errors, and progress calculations
- Passage rotation and test restart
- Practice, race, and 1v1 entry screens
- Ranked/casual queue selection UI
- Clearly labelled prototype-only multiplayer and leaderboard areas

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173 in your browser.

## Backend status

This is currently a frontend milestone. Accounts, persistent player profiles, ranked matchmaking, real-time races, 1v1 sessions, and a live leaderboard still need backend implementation. No opponent simulation is presented as real online multiplayer.

## Planned engineering milestones

1. Add authentication and player profiles.
2. Add PostgreSQL persistence for results, ratings, and match history.
3. Build an authoritative Socket.IO match server for races and duels.
4. Validate WPM and accuracy on the server and add anti-cheat checks.
5. Add ranked matchmaking, placement matches, seasons, and global leaderboards.

Deployment target: Vercel for the frontend and a persistent Node.js host for the WebSocket server.