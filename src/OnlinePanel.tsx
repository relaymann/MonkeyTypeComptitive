import { FormEvent, useEffect, useState } from 'react'
import { io, Socket } from 'socket.io-client'

const configuredServerUrl = (import.meta as any).env?.VITE_SERVER_URL?.trim().replace(/\/+$/, '')
const SERVER_URL = configuredServerUrl || ((import.meta as any).env?.DEV ? 'http://localhost:3001' : '')

type Player = { id: string; username: string; rating?: number }
type MatchResult = { username: string; score?: number; wpm: number; accuracy: number; placement: number; team?: string | null; teamWpm?: number; teamAccuracy?: number; rating?: number; ratingDelta?: number; disconnected?: boolean }
type TeamResult = { team: string; placement: number; tied: boolean; noContest: boolean; score: number; wpm: number; accuracy: number; errors: number; forfeited: boolean }

export default function OnlinePanel() {
  const [token, setToken] = useState(() => localStorage.getItem('mtc_token') || '')
  const [player, setPlayer] = useState<Player | null>(null)
  const [guestUsername, setGuestUsername] = useState('')
  const [socket, setSocket] = useState<Socket | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [mode, setMode] = useState<'race' | 'duel' | 'team'>('duel')
  const [ranked, setRanked] = useState(true)
  const [status, setStatus] = useState('disconnected')
  const [queuePosition, setQueuePosition] = useState(0)
  const [match, setMatch] = useState<any>(null)
  const [typed, setTyped] = useState('')
  const [hasFinishedTyping, setHasFinishedTyping] = useState(false)
  const [finishedTypingAt, setFinishedTypingAt] = useState(0)
  const [opponents, setOpponents] = useState<Record<string, any>>({})
  const [results, setResults] = useState<MatchResult[]>([])
  const [teamResults, setTeamResults] = useState<TeamResult[]>([])
  const [matchStartedAt, setMatchStartedAt] = useState(0)
  const [, setMatchTick] = useState(0)
  const [leaderboard, setLeaderboard] = useState<any[]>([])

  useEffect(() => {
    if (!SERVER_URL) {
      setStatus('offline')
      setAuthError('Online server URL is not configured. Set VITE_SERVER_URL in Vercel to your Render service URL, then redeploy.')
      return
    }
    if (token) fetch(SERVER_URL + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
      .then(response => {
        if (response.status === 401) {
          localStorage.removeItem('mtc_token')
          setToken('')
          setPlayer(null)
          return null
        }
        if (!response.ok) throw new Error('Could not verify the saved session.')
        return response.json()
      })
      .then(data => { if (data?.player) setPlayer(data.player) })
      .catch(() => setStatus('offline'))
    const connection = io(SERVER_URL, { auth: token ? { token } : { guest: true } })
    setSocket(connection)
    connection.on('connect', () => setStatus('connected'))
    connection.on('session:ready', (data: any) => { if (data?.guest) { setGuestUsername(data.username); setRanked(false) } })
    connection.on('connect_error', () => setStatus('offline'))
    connection.on('queue:joined', (data: any) => { setQueuePosition(data.position || 0); setStatus('searching') })
    connection.on('queue:update', (data: any) => { if (data.mode === 'team') setQueuePosition(data.position || 0) })
    connection.on('queue:left', () => { setQueuePosition(0); setStatus('connected') })
    connection.on('queue:error', (data: any) => { setStatus('error'); setAuthError(data.error || 'Queue error') })
    connection.on('match:found', (data: any) => {
      setMatch(data)
      setQueuePosition(0)
      setMatchStartedAt(0)
      setTyped('')
      setHasFinishedTyping(false)
      setFinishedTypingAt(0)
      setResults([])
      setTeamResults([])
      setOpponents({})
      setStatus('matched')
    })
    connection.on('match:started', (data: any) => { setMatchStartedAt(performance.now() - (Date.now() - (data.startedAt || Date.now()))); setStatus('playing') })
    connection.on('race:player-progress', (data: any) => setOpponents(current => ({ ...current, [data.username]: data })))
    connection.on('race:player-left', (data: any) => setOpponents(current => ({ ...current, [data.username]: { left: true, team: data.team } })))
    connection.on('match:ended', (data: any) => {
      const finalResults = data.results || []
      setResults(finalResults)
      setTeamResults(data.teams || [])
      setPlayer(current => {
        const ownResult = current && finalResults.find((result: MatchResult) => result.username === current.username)
        return current && ownResult?.rating !== undefined ? { ...current, rating: ownResult.rating } : current
      })
      setStatus('finished')
    })
    return () => { connection.disconnect(); setSocket(null) }
  }, [token])

  useEffect(() => {
    if (status !== 'playing') return
    const interval = window.setInterval(() => setMatchTick(value => value + 1), 100)
    return () => window.clearInterval(interval)
  }, [status])

  useEffect(() => {
    fetch(SERVER_URL + '/api/leaderboard')
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => setLeaderboard(data.players || []))
      .catch(() => setLeaderboard([]))
  }, [status === 'finished'])

  async function authenticate(event: FormEvent) {
    event.preventDefault()
    setAuthError('')
    const route = authMode === 'register' ? '/api/auth/register' : '/api/auth/login'
    const body = { username, password }
    try {
      if (!SERVER_URL) throw new Error('Online server URL is not configured. Set VITE_SERVER_URL in Vercel to your Render service URL, then redeploy.')
      const response = await fetch(SERVER_URL + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Authentication failed.')
      localStorage.setItem('mtc_token', data.token)
      setPlayer(data.player)
      setToken(data.token)
      setPassword('')
    } catch (error: any) {
      const message = error instanceof TypeError
        ? `Could not reach the online server at ${SERVER_URL}. Check that VITE_SERVER_URL points to your live Render service and that Render allows this Vercel site in CLIENT_ORIGIN.`
        : error.message || 'Could not reach the server.'
      setAuthError(message)
    }
  }

  function queue() {
    if (!socket?.connected) { setStatus('offline'); return }
    setAuthError('')
    setMatch(null)
    setResults([])
    setTeamResults([])
    setTyped('')
    setHasFinishedTyping(false)
    setFinishedTypingAt(0)
    socket.emit('queue:join', { mode, ranked: Boolean(player && ranked) })
  }

  function leave() {
    socket?.emit('queue:leave')
    setMatch(null)
    setTyped('')
    setHasFinishedTyping(false)
    setFinishedTypingAt(0)
    setStatus('connected')
  }

  function updateTyped(value: string) {
    if (!match || status !== 'playing' || hasFinishedTyping) return
    const next = value.slice(0, match.prompt.length)
    setTyped(next)
    socket?.emit('race:progress', { typed: next })
    if (next.length >= match.prompt.length) {
      setHasFinishedTyping(true)
      setFinishedTypingAt(performance.now())
    }
  }

  function signOut() {
    socket?.disconnect()
    localStorage.removeItem('mtc_token')
    setToken('')
    setPlayer(null)
    setMatch(null)
    setResults([])
    setHasFinishedTyping(false)
    setFinishedTypingAt(0)
    setStatus('disconnected')
  }

  const correct = match ? typed.split('').filter((char, index) => char === match.prompt[index]).length : 0
  const elapsedMinutes = matchStartedAt ? Math.max(((finishedTypingAt || performance.now()) - matchStartedAt) / 60000, 1 / 600)
  const wpm = typed.length ? Math.round((correct / 5) / elapsedMinutes) : 0
  const accuracy = typed.length ? Math.round((correct / typed.length) * 100) : 100

  return <section className="online-panel">
    <div className="online-heading">
      <div><small>ONLINE COMPETITION</small><h2>Play against real people.</h2><p>Play instantly as a guest, or sign in to save ranked progress.</p></div>
      <span className={'connection-state ' + status}>{status}</span>
    </div>

    {!player ? <form className="online-auth" onSubmit={authenticate}>
      <div className="online-tabs">
        <button type="button" className={authMode === 'login' ? 'active' : ''} onClick={() => { setAuthMode('login'); setAuthError('') }}>Sign in</button>
        <button type="button" className={authMode === 'register' ? 'active' : ''} onClick={() => { setAuthMode('register'); setAuthError('') }}>Create account</button>
      </div>
      <input required minLength={3} maxLength={20} placeholder="Username" value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" />
      <input required type="password" minLength={authMode === 'register' ? 8 : 1} placeholder="Password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} />
      <button className="online-primary" type="submit">{authMode === 'login' ? 'Sign in' : 'Create account'}</button>
      {authError && <p className="online-error">{authError}</p>}
      <p className="online-guest-note">Or skip the account and play casually.</p>
    </form> : <div className="online-account">
      <div><small>SIGNED IN AS</small><strong>{player.username} · {player.rating ?? 1000} rating</strong></div>
      <button onClick={signOut}>Sign out</button>
    </div>}
    {!player && <div className="online-account"><div><small>PLAYING AS GUEST</small><strong>{guestUsername || 'Guest'} · Casual matches</strong></div></div>}

    <div className="online-queue">
      <div className="online-tabs">
        <button type="button" className={mode === 'duel' ? 'active' : ''} disabled={status === 'searching' || status === 'matched' || status === 'playing'} onClick={() => setMode('duel')}>1v1 duel</button>
        <button type="button" className={mode === 'team' ? 'active' : ''} disabled={status === 'searching' || status === 'matched' || status === 'playing'} onClick={() => setMode('team')}>2v2 teams</button>
        <button type="button" className={mode === 'race' ? 'active' : ''} disabled={status === 'searching' || status === 'matched' || status === 'playing'} onClick={() => setMode('race')}>Live race</button>
      </div>
      <p>{mode === 'duel' ? 'Find one opponent for a head-to-head match.' : mode === 'team' ? 'Team up in a 2v2. Four players type independently; both teammates’ WPM are added together.' : 'Race other players in a shared typing lobby.'}</p>
      <label className="ranked-toggle"><input type="checkbox" checked={Boolean(player && ranked)} disabled={!player || status === 'searching' || status === 'matched' || status === 'playing'} onChange={event => setRanked(event.target.checked)} /> Ranked matchmaking <span>{!player ? 'Sign in required · guests play casually' : ranked ? 'Rating changes apply' : 'Casual · no rating changes'}</span></label>
      {status === 'searching' ? <><p className="online-queue-wait">{mode === 'team' ? 'Waiting for 4 players · ' + queuePosition + '/4 found' : 'Searching for opponents…'}</p><button className="online-primary" onClick={leave}>Leave matchmaking queue</button></> : <button className="online-primary" onClick={queue} disabled={status === 'offline' || status === 'playing' || status === 'matched'}>{status === 'playing' || status === 'matched' ? 'Match in progress' : 'Find a match'}</button>}
    </div>

    {match && <div className="online-match">
      <div className="online-match-head"><strong>{match.ranked ? 'RANKED ' : 'CASUAL '}{match.mode === 'team' ? '2V2 TEAM MATCH' : match.mode === 'duel' ? '1V1 DUEL' : 'LIVE RACE'}</strong><span>{status === 'matched' ? 'Starting soon…' : status}</span></div>
      {match.mode === 'team' && <div className="online-team-roster">{['A', 'B'].map(team => <div key={team}><strong>TEAM {team}</strong>{match.players?.filter((item: any) => item.team === team).map((item: any) => <span key={item.username}>{item.username}{item.username === player?.username ? ' · YOU' : ''}</span>)}</div>)}</div>}
      <div className="online-prompt">{match.prompt}</div>
      {status === 'playing' && <textarea autoFocus value={typed} onChange={event => updateTyped(event.target.value)} onPaste={event => event.preventDefault()} disabled={hasFinishedTyping} placeholder={hasFinishedTyping ? 'Finished — waiting for the other players…' : 'Type the passage here…'} spellCheck={false} />}
      <div className="online-match-stats"><span>{hasFinishedTyping ? 'Finished · ' : 'Your speed: '}{wpm} WPM</span><span>{accuracy}% accuracy</span><span>{Math.round(typed.length / match.prompt.length * 100)}% complete</span></div>
      {Object.entries(opponents).map(([name, data]: [string, any]) => <div className="online-opponent" key={name}><b>{name}{match.mode === 'team' ? ' · TEAM ' + data.team : ''}</b><span>{data.left ? 'Disconnected · forfeited' : data.wpm + ' WPM · ' + data.progress + '%'}</span></div>)}
      {status === 'finished' && match.mode === 'team' && teamResults.map(team => <div className="online-opponent online-team-result" key={team.team}><b>{team.noContest ? 'NO CONTEST' : team.tied ? 'TIE' : team.placement === 1 ? 'WINNER' : 'RUNNER-UP'} · TEAM {team.team}{team.forfeited ? ' · FORFEIT' : ''}</b><span>{team.score} team points · {team.wpm} combined WPM · {team.accuracy}% accuracy · {team.errors} errors</span></div>)}
      {status === 'finished' && results.map(result => <div className="online-opponent" key={result.username}><b>{match.mode === 'team' ? 'Team ' + result.team + ' · ' : '#' + result.placement + ' '}{result.username}</b><span>{result.score ?? 0} individual points · {result.wpm} WPM · {result.accuracy}% accuracy{result.ratingDelta !== undefined && match.ranked ? ' · ' + (result.ratingDelta >= 0 ? '+' : '') + result.ratingDelta + ' rating' : ''}</span></div>)}
    </div>}

    <div className="online-leaderboard">
      <div className="online-match-head"><strong>SERVER LEADERBOARD</strong><span>Average match WPM</span></div>
      {leaderboard.length ? leaderboard.slice(0, 5).map((entry, index) => <div className="online-opponent" key={entry.username}><b>#{index + 1} {entry.username}</b><span>{entry.rating} rating · {entry.average_wpm} avg WPM · {entry.matches_played} matches</span></div>) : <p>No completed online matches yet.</p>}
    </div>
    {authError && player && <p className="online-error">{authError}</p>}
  </section>
}
