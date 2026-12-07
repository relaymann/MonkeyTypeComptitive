import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'

const registerSchema = z.object({
  username: z.string().trim().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(72)
})

const loginSchema = z.object({
  username: z.string().trim().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/),
  password: z.string().min(1).max(72)
})

function tokenFor(player) {
  return jwt.sign(
    { sub: player.id, username: player.username },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  )
}

export function registerAuthRoutes(app, pool) {
  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: 'Invalid registration details.' })

      const { username, email, password } = parsed.data
      const passwordHash = await bcrypt.hash(password, 12)
      const result = await pool.query(
        'INSERT INTO players (username, email, password_hash) VALUES ($1, $2, $3) RETURNING id, username, email, rating',
        [username, email.toLowerCase(), passwordHash]
      )
      const player = result.rows[0]
      return res.status(201).json({ token: tokenFor(player), player })
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'That username or email is already registered.' })
      next(error)
    }
  })

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: 'Invalid username or password.' })

      const result = await pool.query(
        'SELECT id, username, email, password_hash, rating FROM players WHERE LOWER(username) = LOWER($1)',
        [parsed.data.username]
      )
      const player = result.rows[0]
      if (!player || !(await bcrypt.compare(parsed.data.password, player.password_hash))) {
        return res.status(401).json({ error: 'Invalid username or password.' })
      }

      const publicPlayer = { id: player.id, username: player.username, email: player.email, rating: Number(player.rating) }
      return res.json({ token: tokenFor(publicPlayer), player: publicPlayer })
    } catch (error) {
      next(error)
    }
  })
}

export function verifyToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET)
}
