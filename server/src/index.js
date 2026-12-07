import 'dotenv/config'
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import express from 'express'
import cors from 'cors'
import pg from 'pg'
import { Server } from 'socket.io'
import { registerAuthRoutes, verifyToken } from './auth.js'
import { attachMatchmaking } from './matchmaking.js'

const { Pool } = pg
const required = ['DATABASE_URL', 'JWT_SECRET']
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`)
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined })
const app = express()
const server = http.createServer(app)
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(value => value.trim().replace(/\/+$/, '')).filter(Boolean)
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin.replace(/\/+$/, ''))) return callback(null, true)
    return callback(new Error('Origin ' + origin + ' is not allowed. Add the exact Vercel site URL to CLIENT_ORIGIN.'))
  },
  credentials: true
}

app.use(cors(corsOptions))
app.use(express.json({ limit: '20kb' }))
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ok', database: 'connected' })
  } catch {
    res.status(503).json({ status: 'error', database: 'unavailable' })
  }
})

registerAuthRoutes(app, pool)

app.get('/api/auth/me', async (req, res, next) => {
  try {
    const header = req.headers.authorization || ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (!token) return res.status(401).json({ error: 'Authentication required.' })
    let identity
    try { identity = verifyToken(token) } catch { return res.status(401).json({ error: 'Session expired.' }) }
    const result = await pool.query('SELECT id, username, email, rating FROM players WHERE id = $1', [identity.sub])
    if (!result.rows[0]) return res.status(401).json({ error: 'Account not found.' })
    return res.json({ player: result.rows[0] })
  } catch (error) {
    next(error)
  }
})

app.get('/api/leaderboard', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT p.username,
             p.rating,
             COALESCE(ROUND(AVG(mp.wpm))::int, 0) AS average_wpm,
             COUNT(*)::int AS matches_played,
             COALESCE(ROUND(AVG(mp.accuracy), 2), 0) AS accuracy
      FROM players p
      JOIN match_players mp ON mp.player_id = p.id
      JOIN matches m ON m.id = mp.match_id AND m.status = 'completed'
      GROUP BY p.id, p.username, p.rating
      ORDER BY p.rating DESC, average_wpm DESC, accuracy DESC
      LIMIT 50
    `)
    res.json({ players: result.rows })
  } catch (error) {
    next(error)
  }
})

app.use((error, _req, res, _next) => {
  console.error(error)
  res.status(500).json({ error: 'Internal server error.' })
})

const io = new Server(server, {
  cors: corsOptions,
  transports: ['websocket', 'polling']
})

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token
    if (token) {
      socket.data.player = verifyToken(token)
      socket.data.player.guest = false
      return next()
    }
    if (socket.handshake.auth?.guest === true) {
      const id = randomUUID()
      socket.data.player = { sub: id, username: `Guest-${id.slice(0, 6)}`, guest: true }
      return next()
    }
    return next(new Error('Authentication required.'))
  } catch {
    next(new Error('Invalid or expired authentication token.'))
  }
})

attachMatchmaking(io, pool)

const port = Number(process.env.PORT || 3001)
server.listen(port, () => {
  console.log(`MonkeyTypeComptitive API and match server listening on :${port}`)
})
