import { randomUUID } from 'node:crypto'

const passages = [
  'Great things are done by a series of small things brought together. Focus on the next word, keep your rhythm steady, and let accuracy lead the way.',
  'The fastest typists are not always the ones who rush. Consistency, calm decisions, and clean keystrokes build speed that lasts.',
  'Every match is a new opportunity to improve. Read ahead, trust your muscle memory, and keep moving when a sentence gets difficult.'
]

const queues = { race: [], duel: [] }
const rooms = new Map()
const MAX_MATCH_MS = 90_000

function passage() {
  const base = passages[Math.floor(Math.random() * passages.length)]
  return (base + ' ').repeat(4).trim()
}

function scoreProgress(text, typed, startedAt) {
  const value = String(typed).slice(0, text.length)
  let correct = 0
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === text[i]) correct += 1
  }
  const errors = value.length - correct
  const elapsedMinutes = Math.max((Date.now() - startedAt) / 60_000, 1 / 60)
  return {
    typedLength: value.length,
    wpm: Math.round((correct / 5) / elapsedMinutes),
    accuracy: value.length ? Math.round((correct / value.length) * 10000) / 100 : 100,
    errors,
    progress: Math.round((value.length / text.length) * 100)
  }
}

export function attachMatchmaking(io, pool) {
  function removeFromQueues(socketId) {
    for (const mode of Object.keys(queues)) {
      queues[mode] = queues[mode].filter(entry => entry.socketId !== socketId)
    }
  }

  async function createRoom(mode, entries) {
    const id = randomUUID()
    const text = passage()
    const room = {
      id,
      mode,
      text,
      players: new Map(),
      startedAt: null,
      timer: null,
      finished: false
    }

    for (const entry of entries) {
      room.players.set(entry.socketId, {
        socketId: entry.socketId,
        playerId: entry.playerId,
        username: entry.username,
        progress: { typedLength: 0, wpm: 0, accuracy: 100, errors: 0, progress: 0 },
        finishedAt: null
      })
    }

    const dbMatch = await pool.query(
      'INSERT INTO matches (mode, prompt, status) VALUES ($1, $2, $3) RETURNING id',
      [mode, text, 'active']
    )
    room.id = dbMatch.rows[0].id
    rooms.set(room.id, room)

    for (const player of room.players.values()) {
      await pool.query(
        'INSERT INTO match_players (match_id, player_id) VALUES ($1, $2)',
        [room.id, player.playerId]
      )
      io.to(player.socketId).emit('match:found', {
        matchId: room.id,
        mode,
        prompt: text,
        players: [...room.players.values()].map(item => ({ username: item.username }))
      })
    }

    room.timer = setTimeout(() => finishRoom(room, io, pool).catch(error => console.error('Match finalization failed:', error)), MAX_MATCH_MS)
    setTimeout(() => {
      if (room.finished) return
      room.startedAt = Date.now()
      io.to(room.id).emit('match:started', { startedAt: room.startedAt, durationMs: MAX_MATCH_MS })
    }, 3000)
  }

  async function finishRoom(room, ioRef, db) {
    if (room.finished) return
    room.finished = true
    clearTimeout(room.timer)

    const standings = [...room.players.values()].sort((a, b) => {
      if (a.finishedAt && b.finishedAt) return a.finishedAt - b.finishedAt
      if (a.finishedAt) return -1
      if (b.finishedAt) return 1
      return b.progress.progress - a.progress.progress || b.progress.wpm - a.progress.wpm
    })

    for (let i = 0; i < standings.length; i += 1) {
      const player = standings[i]
      await db.query(
        'UPDATE match_players SET wpm = $1, accuracy = $2, errors = $3, placement = $4, finished_at = $5 WHERE match_id = $6 AND player_id = $7',
        [player.progress.wpm, player.progress.accuracy, player.progress.errors, i + 1, player.finishedAt ? new Date(player.finishedAt) : null, room.id, player.playerId]
      )
    }
    await db.query("UPDATE matches SET status = 'completed', ended_at = NOW() WHERE id = $1", [room.id])

    const result = standings.map((player, index) => ({
      username: player.username,
      wpm: player.progress.wpm,
      accuracy: player.progress.accuracy,
      errors: player.progress.errors,
      placement: index + 1
    }))
    ioRef.to(room.id).emit('match:ended', { matchId: room.id, results: result })
    rooms.delete(room.id)
  }

  io.on('connection', socket => {
    const identity = socket.data.player

    socket.on('queue:join', async payload => {
      const mode = payload?.mode
      if (mode !== 'race' && mode !== 'duel') {
        socket.emit('queue:error', { error: 'Choose a valid queue.' })
        return
      }
      removeFromQueues(socket.id)
      const queue = queues[mode]
      if (queue.some(entry => entry.playerId === identity.sub)) {
        socket.emit('queue:error', { error: 'You are already queued.' })
        return
      }
      queue.push({ socketId: socket.id, playerId: identity.sub, username: identity.username })
      socket.emit('queue:joined', { mode, position: queue.length })

      const required = 2
      if (queue.length >= required) {
        const selected = queue.splice(0, mode === 'duel' ? 2 : Math.min(queue.length, 8))
        try {
          await createRoom(mode, selected)
          for (const entry of selected) {
            const target = io.sockets.sockets.get(entry.socketId)
            if (target) target.join([...rooms.values()].find(room => [...room.players.keys()].includes(entry.socketId))?.id)
          }
        } catch (error) {
          for (const entry of selected) io.to(entry.socketId).emit('queue:error', { error: 'Could not create a match. Please try again.' })
          console.error('Match creation failed:', error)
        }
      }
    })

    socket.on('queue:leave', () => {
      removeFromQueues(socket.id)
      socket.emit('queue:left')
    })

    socket.on('race:progress', async payload => {
      const room = [...rooms.values()].find(candidate => candidate.players.has(socket.id))
      if (!room || !room.startedAt || room.finished) return
      const player = room.players.get(socket.id)
      if (player.finishedAt) return

      const typed = typeof payload?.typed === 'string' ? payload.typed : ''
      const elapsedSeconds = Math.max((Date.now() - room.startedAt) / 1000, 0)
      const maximumPlausibleCharacters = Math.ceil(elapsedSeconds * 35) + 4
      if (typed.length > maximumPlausibleCharacters) return
      player.progress = scoreProgress(room.text, typed, room.startedAt)
      if (player.progress.typedLength >= room.text.length) player.finishedAt = Date.now()

      socket.to(room.id).emit('race:player-progress', {
        username: player.username,
        ...player.progress,
        finished: Boolean(player.finishedAt)
      })

      if ([...room.players.values()].every(item => item.finishedAt)) {
        await finishRoom(room, io, pool)
      }
    })

    socket.on('disconnect', () => {
      removeFromQueues(socket.id)
      for (const room of rooms.values()) {
        if (room.players.has(socket.id) && !room.finished) {
          const player = room.players.get(socket.id)
          player.finishedAt = Date.now()
          player.progress.progress = Math.max(player.progress.progress, 0)
          socket.to(room.id).emit('race:player-left', { username: player.username })
          if ([...room.players.values()].every(item => item.finishedAt)) finishRoom(room, io, pool).catch(console.error)
        }
      }
    })
  })
}
