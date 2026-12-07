import { randomUUID } from 'node:crypto'

const passages = [
  'Great things are done by a series of small things brought together. Focus on the next word, keep your rhythm steady, and let accuracy lead the way.',
  'The fastest typists are not always the ones who rush. Consistency, calm decisions, and clean keystrokes build speed that lasts.',
  'Every match is a new opportunity to improve. Read ahead, trust your muscle memory, and keep moving when a sentence gets difficult.'
]

const queues = { race: { ranked: [], casual: [] }, duel: { ranked: [], casual: [] }, team: { ranked: [], casual: [] } }
const rooms = new Map()
const queueTimers = new Map()
const reservedPlayers = new Set()
const MAX_MATCH_MS = 180_000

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
  const elapsedMinutes = Math.max((Date.now() - startedAt) / 60_000, 1 / 60_000)
  return {
    typedLength: value.length,
    wpm: Math.round((correct / 5) / elapsedMinutes),
    accuracy: value.length ? Math.round((correct / value.length) * 10000) / 100 : 100,
    errors,
    progress: Math.round((value.length / text.length) * 100)
  }
}

export function attachMatchmaking(io, pool) {
  function broadcastQueue(mode, ranked) {
    const entries = queues[mode][ranked ? 'ranked' : 'casual']
    for (const entry of entries) {
      io.to(entry.socketId).emit('queue:update', { mode, ranked, position: entries.length, required: mode === 'team' ? 4 : mode === 'duel' ? 2 : 2 })
    }
  }

  function removeFromQueues(socketId) {
    for (const mode of Object.keys(queues)) {
      for (const type of ['ranked', 'casual']) {
        queues[mode][type] = queues[mode][type].filter(entry => entry.socketId !== socketId)
        broadcastQueue(mode, type === 'ranked')
      }
    }
  }

  async function createRoom(mode, entries, ranked) {
    const id = randomUUID()
    const text = passage()
    const room = {
      id,
      mode,
      ranked,
      text,
      players: new Map(),
      startedAt: null,
      timer: null,
      countdownTimer: null,
      startRetryTimer: null,
      retryTimer: null,
      finalizing: false,
      finished: false
    }

    for (const entry of entries) {
      room.players.set(entry.socketId, {
        socketId: entry.socketId,
        playerId: entry.playerId,
        username: entry.username,
        progress: { typedLength: 0, wpm: 0, accuracy: 100, errors: 0, progress: 0 },
        finishedAt: null,
        disconnected: false,
        team: null,
        guest: entry.guest === true
      })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const registeredIds = entries.filter(entry => !entry.guest).map(entry => entry.playerId)
      const ratingResult = registeredIds.length
        ? await client.query('SELECT id, rating FROM players WHERE id = ANY($1::uuid[])', [registeredIds])
        : { rows: [] }
      const ratings = new Map(ratingResult.rows.map(row => [row.id, Number(row.rating)]))
      for (const player of room.players.values()) player.rating = player.guest ? null : (ratings.get(player.playerId) ?? 1000)
      if (mode === 'team') {
        const tieBreak = new Map([...room.players.values()].map(player => [player.playerId, Math.random()]))
        const balanced = [...room.players.values()].sort((a, b) => b.rating - a.rating || tieBreak.get(a.playerId) - tieBreak.get(b.playerId))
        balanced[0].team = 'A'
        balanced[3].team = 'A'
        balanced[1].team = 'B'
        balanced[2].team = 'B'
      }

      const dbMatch = await client.query(
        'INSERT INTO matches (mode, prompt, status, ranked) VALUES ($1, $2, $3, $4) RETURNING id',
        [mode, text, 'active', ranked]
      )
      room.id = dbMatch.rows[0].id

      for (const player of room.players.values()) {
        if (player.guest) continue
        await client.query(
          'INSERT INTO match_players (match_id, player_id, rating_before, team_id) VALUES ($1, $2, $3, $4)',
          [room.id, player.playerId, player.rating ?? 1000, player.team]
        )
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }

    rooms.set(room.id, room)
    for (const player of room.players.values()) {
      if (!io.sockets.sockets.has(player.socketId)) {
        player.disconnected = true
        player.finishedAt = Date.now()
        continue
      }
      io.to(player.socketId).emit('match:found', {
        matchId: room.id,
        mode,
        ranked,
        prompt: text,
        players: [...room.players.values()].map(item => ({ username: item.username, rating: item.rating, team: item.team }))
      })
    }

    const beginMatch = async () => {
      room.startRetryTimer = null
      if (room.finished || room.startedAt) return
      const startedAt = Date.now()
      try {
        await pool.query('UPDATE matches SET started_at = NOW() WHERE id = $1', [room.id])
        room.startedAt = startedAt
        room.timer = setTimeout(() => finalizeWithRetry(room), MAX_MATCH_MS)
        io.to(room.id).emit('match:started', { startedAt, durationMs: MAX_MATCH_MS })
      } catch (error) {
        console.error('Could not start match:', error)
        room.startRetryTimer = setTimeout(beginMatch, 5000)
      }
    }
    if ([...room.players.values()].every(player => player.finishedAt)) finalizeWithRetry(room)
    else room.countdownTimer = setTimeout(beginMatch, 3000)
  }

  async function startMatch(mode, ranked, selected) {
    for (const entry of selected) reservedPlayers.add(entry.playerId)
    try {
      await createRoom(mode, selected, ranked)
      const room = [...rooms.values()].find(candidate => selected.every(entry => candidate.players.has(entry.socketId)))
      const disconnectedPlayers = []
      for (const entry of selected) {
        const target = io.sockets.sockets.get(entry.socketId)
        const player = room?.players.get(entry.socketId)
        if (target && room) target.join(room.id)
        else if (player && !player.finishedAt) {
          player.disconnected = true
          player.finishedAt = Date.now()
          disconnectedPlayers.push(player)
        }
      }
      if (room) for (const player of disconnectedPlayers) io.to(room.id).emit('race:player-left', { username: player.username, team: player.team })
      if (room && [...room.players.values()].every(player => player.finishedAt)) {
        clearTimeout(room.countdownTimer)
        finalizeWithRetry(room)
      }
    } catch (error) {
      for (const entry of selected) reservedPlayers.delete(entry.playerId)
      for (const entry of selected) io.to(entry.socketId).emit('queue:error', { error: 'Could not create a match. Please try again.' })
      console.error('Match creation failed:', error)
    }
  }

  async function finishRoom(room, ioRef, db) {
    if (room.finished || room.finalizing) return
    room.finalizing = true
    const players = [...room.players.values()]
    const endedAt = Date.now()
    for (const player of players) {
      if (room.startedAt && !player.disconnected) {
        const stopAt = player.finishedAt || endedAt
        const elapsedMinutes = Math.max((stopAt - room.startedAt) / 60_000, 1 / 60_000)
        const correctCharacters = Math.max(0, player.progress.typedLength - player.progress.errors)
        player.progress.wpm = Math.round((correctCharacters / 5) / elapsedMinutes)
      }
    }
    const teams = room.mode === 'team' ? ['A', 'B'].map(id => {
      const members = players.filter(player => player.team === id)
      const typed = members.reduce((sum, player) => sum + player.progress.typedLength, 0)
      const score = members.reduce((sum, player) => sum + player.progress.typedLength - player.progress.errors, 0)
      return {
        id, players: members,
        score,
        typed,
        wpm: members.reduce((sum, player) => sum + player.progress.wpm, 0),
        accuracy: typed ? (score / typed) * 100 : 100,
        errors: members.reduce((sum, player) => sum + player.progress.errors, 0),
        forfeited: members.some(player => player.disconnected)
      }
    }) : []
    const ratingDeltas = new Map()
    const teamPlacements = new Map()
    let teamTied = false
    let bothTeamsForfeited = false
    let standings

    if (room.mode === 'team') {
      const originalTeams = [...teams]
      const ratingByTeam = new Map(originalTeams.map(team => [team.id, team.players.reduce((sum, player) => sum + player.rating, 0) / Math.max(1, team.players.length)]))
      teams.sort((a, b) => Number(a.forfeited) - Number(b.forfeited) || b.score - a.score || b.wpm - a.wpm || b.accuracy - a.accuracy || a.id.localeCompare(b.id))
      const expectedA = 1 / (1 + Math.pow(10, (ratingByTeam.get('B') - ratingByTeam.get('A')) / 400))
      const teamA = teams.find(team => team.id === 'A')
      const teamB = teams.find(team => team.id === 'B')
      const bothForfeit = teamA.forfeited && teamB.forfeited
      const tied = !teamA.forfeited && !teamB.forfeited && teamA.score === teamB.score && teamA.wpm === teamB.wpm && teamA.accuracy === teamB.accuracy
      teamTied = tied
      bothTeamsForfeited = bothForfeit
      teams.forEach((team, index) => teamPlacements.set(team.id, tied || bothForfeit ? 1 : index + 1))
      for (const team of teams) {
        const won = team === teams[0] && !tied
        const actual = team.forfeited ? 0 : tied ? 0.5 : won ? 1 : 0
        const expected = team.id === 'A' ? expectedA : 1 - expectedA
        const delta = room.ranked && !bothForfeit ? Math.round(32 * (actual - expected)) : 0
        for (const player of team.players) ratingDeltas.set(player.playerId, delta)
      }
      standings = teams.flatMap((team, index) => team.players.map(player => ({ player, placement: tied || bothForfeit ? 1 : index + 1, team })))
    } else {
      const ordered = players.sort((a, b) => {
        if (a.disconnected !== b.disconnected) return a.disconnected ? 1 : -1
        if (a.finishedAt && b.finishedAt) return a.finishedAt - b.finishedAt
        if (a.finishedAt) return -1
        if (b.finishedAt) return 1
        return b.progress.progress - a.progress.progress || b.progress.wpm - a.progress.wpm
      })
      standings = ordered.map((player, index) => ({ player, placement: index + 1, team: null }))
      for (let index = 0; index < standings.length; index += 1) {
        const player = standings[index].player
        let expectedTotal = 0, actualTotal = 0, opponents = 0
        if (room.ranked && standings.length > 1) {
          for (let otherIndex = 0; otherIndex < standings.length; otherIndex += 1) {
            if (otherIndex === index) continue
            const opponent = standings[otherIndex].player
            expectedTotal += 1 / (1 + Math.pow(10, (opponent.rating - player.rating) / 400))
            actualTotal += player.disconnected ? 0 : opponent.disconnected ? 1 : index < otherIndex ? 1 : 0
            opponents += 1
          }
        }
        ratingDeltas.set(player.playerId, opponents ? Math.round(32 * ((actualTotal / opponents) - (expectedTotal / opponents))) : 0)
      }
    }

    let client
    try {
      client = await db.connect()
      await client.query('BEGIN')
      const matchState = await client.query('SELECT status FROM matches WHERE id = $1 FOR UPDATE', [room.id])
      if (!matchState.rows[0]) throw new Error('Match record no longer exists.')
      if (matchState.rows[0].status !== 'completed') {
        for (const row of standings) {
        const player = row.player
        if (player.guest) continue
        const delta = ratingDeltas.get(player.playerId) || 0
        if (room.ranked && delta !== 0) await client.query('UPDATE players SET rating = GREATEST(0, rating + $1) WHERE id = $2', [delta, player.playerId])
        await client.query(
          'UPDATE match_players SET wpm = $1, accuracy = $2, errors = $3, placement = $4, finished_at = $5, rating_before = $6, rating_delta = $7, team_id = $8, score = $9 WHERE match_id = $10 AND player_id = $11',
          [player.progress.wpm, player.progress.accuracy, player.progress.errors, row.placement, player.finishedAt ? new Date(player.finishedAt) : null, player.rating, delta, player.team, Math.max(0, player.progress.typedLength - player.progress.errors), room.id, player.playerId]
        )
      }
        await client.query("UPDATE matches SET status = 'completed', ended_at = NOW() WHERE id = $1", [room.id])
      }
      await client.query('COMMIT')
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => {})
      room.finalizing = false
      throw error
    } finally {
      client?.release()
    }

    room.finished = true
    room.finalizing = false
    clearTimeout(room.timer)
    clearTimeout(room.countdownTimer)
    clearTimeout(room.startRetryTimer)
    clearTimeout(room.retryTimer)
    const result = standings.map(row => ({
      username: row.player.username,
      wpm: row.player.progress.wpm,
      score: Math.max(0, row.player.progress.typedLength - row.player.progress.errors),
      accuracy: row.player.progress.accuracy,
      errors: row.player.progress.errors,
      placement: row.placement,
      team: row.player.team,
      teamWpm: row.team?.wpm,
      teamAccuracy: row.team ? Math.round(row.team.accuracy * 100) / 100 : undefined,
      rating: row.player.guest ? null : Math.max(0, row.player.rating + (ratingDeltas.get(row.player.playerId) || 0)),
      ratingDelta: row.player.guest ? 0 : (ratingDeltas.get(row.player.playerId) || 0),
      disconnected: row.player.disconnected
    }))
    ioRef.to(room.id).emit('match:ended', { matchId: room.id, mode: room.mode, teams: teams.map(team => ({ team: team.id, placement: teamPlacements.get(team.id) || 1, tied: teamTied, noContest: bothTeamsForfeited, score: team.score, wpm: team.wpm, accuracy: Math.round(team.accuracy * 100) / 100, errors: team.errors, forfeited: team.forfeited })), results: result })
    rooms.delete(room.id)
    for (const player of room.players.values()) reservedPlayers.delete(player.playerId)
  }

  function finalizeWithRetry(room) {
    finishRoom(room, io, pool).catch(error => {
      console.error('Match finalization failed; retrying:', error)
      if (!room.finished && !room.retryTimer) {
        room.retryTimer = setTimeout(() => {
          room.retryTimer = null
          finalizeWithRetry(room)
        }, 5000)
      }
    })
  }

  io.on('connection', socket => {
    const identity = socket.data.player
    socket.emit('session:ready', { guest: identity.guest === true, username: identity.username })

    socket.on('queue:join', async payload => {
      const mode = payload?.mode
      if (mode !== 'race' && mode !== 'duel' && mode !== 'team') {
        socket.emit('queue:error', { error: 'Choose a valid queue.' })
        return
      }
      removeFromQueues(socket.id)
      const alreadyQueued = Object.values(queues).some(modeQueues => Object.values(modeQueues).some(entries => entries.some(entry => entry.playerId === identity.sub)))
      const alreadyPlaying = reservedPlayers.has(identity.sub) || [...rooms.values()].some(room => [...room.players.values()].some(player => player.playerId === identity.sub))
      if (alreadyQueued || alreadyPlaying) {
        socket.emit('queue:error', { error: 'This account is already queued or in a match.' })
        return
      }
      const ranked = payload?.ranked === true
      if (identity.guest && ranked) {
        socket.emit('queue:error', { error: 'Ranked matches require an account. Choose casual matchmaking.' })
        return
      }
      const queue = queues[mode][ranked ? 'ranked' : 'casual']
      if (queue.some(entry => entry.playerId === identity.sub)) {
        socket.emit('queue:error', { error: 'You are already queued.' })
        return
      }
      queue.push({ socketId: socket.id, playerId: identity.sub, username: identity.username, guest: identity.guest === true })
      socket.emit('queue:joined', { mode, ranked, position: queue.length })
      broadcastQueue(mode, ranked)

      if (mode === 'team' && queue.length >= 4) {
        await startMatch(mode, ranked, queue.splice(0, 4))
        broadcastQueue(mode, ranked)
      } else if (mode === 'duel' && queue.length >= 2) {
        await startMatch(mode, ranked, queue.splice(0, 2))
        broadcastQueue(mode, ranked)
      } else if (mode === 'race' && queue.length >= 2) {
        const queueKey = mode + ':' + (ranked ? 'ranked' : 'casual')
        if (queue.length >= 8) {
          clearTimeout(queueTimers.get(queueKey))
          queueTimers.delete(queueKey)
          await startMatch(mode, ranked, queue.splice(0, 8))
          broadcastQueue(mode, ranked)
        } else if (!queueTimers.has(queueKey)) {
          const timer = setTimeout(async () => {
            queueTimers.delete(queueKey)
            const waiting = queues[mode][ranked ? 'ranked' : 'casual']
            if (waiting.length >= 2) await startMatch(mode, ranked, waiting.splice(0, Math.min(waiting.length, 8)))
            broadcastQueue(mode, ranked)
          }, 5000)
          queueTimers.set(queueKey, timer)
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
        team: player.team,
        ...player.progress,
        finished: Boolean(player.finishedAt)
      })

      if ([...room.players.values()].every(item => item.finishedAt)) {
        finalizeWithRetry(room)
      }
    })

    socket.on('disconnect', () => {
      removeFromQueues(socket.id)
      for (const room of rooms.values()) {
        if (room.players.has(socket.id) && !room.finished) {
          const player = room.players.get(socket.id)
          if (!player.finishedAt) {
            const disconnectedAt = Date.now()
            if (room.startedAt) {
              const elapsedMinutes = Math.max((disconnectedAt - room.startedAt) / 60_000, 1 / 60_000)
              const correctCharacters = Math.max(0, player.progress.typedLength - player.progress.errors)
              player.progress.wpm = Math.round((correctCharacters / 5) / elapsedMinutes)
            }
            player.finishedAt = disconnectedAt
            player.disconnected = true
            socket.to(room.id).emit('race:player-left', { username: player.username, team: player.team })
          }
          if ([...room.players.values()].every(item => item.finishedAt)) finalizeWithRetry(room)
        }
      }
    })
  })
}
