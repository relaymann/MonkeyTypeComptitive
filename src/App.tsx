import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, Crown, Keyboard, Medal, RotateCcw, Swords, Target, Timer, Trophy, Users, Zap } from 'lucide-react'
import OnlinePanel from './OnlinePanel'

type Mode = 'practice' | 'race' | 'duel'
type Duration = 15 | 30 | 60

const passages = [
  'Great things are done by a series of small things brought together. Focus on the next word, keep your rhythm steady, and let accuracy lead the way.',
  'The fastest typists are not always the ones who rush. Consistency, calm decisions, and clean keystrokes build speed that lasts.',
  'Every match is a new opportunity to improve. Read ahead, trust your muscle memory, and keep moving when a sentence gets difficult.'
]

export default function App() {
  const [mode, setMode] = useState<Mode>('practice')
  const [duration, setDuration] = useState<Duration>(30)
  const [passageIndex, setPassageIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [started, setStarted] = useState(false)
  const [remaining, setRemaining] = useState(30)
  const [finished, setFinished] = useState(false)
  const [ranked, setRanked] = useState(true)

  const target = useMemo(() => (passages[passageIndex] + ' ').repeat(4).trim(), [passageIndex])
  const correct = typed.split('').filter((char, index) => char === target[index]).length
  const errors = typed.length - correct
  const accuracy = typed.length ? Math.round(correct / typed.length * 100) : 100
  const elapsed = duration - remaining
  const wpm = elapsed > 0 ? Math.round(correct / 5 / (elapsed / 60)) : 0
  const progress = Math.min(100, typed.length / target.length * 100)
  const complete = finished || typed.length >= target.length

  useEffect(() => {
    if (!started || complete || remaining <= 0) return
    const timer = window.setInterval(() => setRemaining(value => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [started, complete, remaining])

  useEffect(() => {
    if (started && remaining === 0) setFinished(true)
  }, [started, remaining])

  function reset(nextPassage = false) {
    setTyped('')
    setStarted(false)
    setFinished(false)
    setRemaining(duration)
    if (nextPassage) setPassageIndex(value => (value + 1) % passages.length)
  }

  function selectMode(next: Mode) {
    setMode(next)
    reset()
  }

  function onType(value: string) {
    if (complete) return
    if (value.length && !started) setStarted(true)
    setTyped(value.slice(0, target.length))
    if (value.length >= target.length) setFinished(true)
  }

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-icon"><Keyboard size={19}/></span><span>monkeytype<span className="brand-green">competitive</span></span></a>
        <nav>
          <button className={mode === 'practice' ? 'nav-active' : ''} onClick={() => selectMode('practice')}>Practice</button>
          <button className={mode === 'race' ? 'nav-active' : ''} onClick={() => selectMode('race')}>Races</button>
          <button className={mode === 'duel' ? 'nav-active' : ''} onClick={() => selectMode('duel')}>1v1 duels</button>
          <a href="#leaderboard">Leaderboard</a>
        </nav>
        <div className="profile"><span className="status-dot"/> <span>PRESEASON</span><div className="avatar">G</div></div>
      </header>

      <main>
        <section className="hero">
          <div><div className="eyebrow"><span/> THE TYPING ARENA</div><h1>Make every keystroke <em>count.</em></h1><p>Train your speed. Challenge your friends. Climb the ranks.</p></div>
          <div className="season"><Trophy size={21}/><div><small>CURRENT SEASON</small><strong>Season Zero</strong><span>The proving grounds</span></div><b>PRESEASON</b></div>
        </section>

        <section className="stats">
          <div><Zap/><strong>72 <small>WPM</small></strong><span>PERSONAL BEST</span></div>
          <div><Target/><strong>98.4<small>%</small></strong><span>BEST ACCURACY</span></div>
          <div><Activity/><strong>4 <small>days</small></strong><span>DAILY STREAK</span></div>
          <div><Medal/><strong>Unranked</strong><span>COMPETITIVE RANK</span></div>
        </section>

        <div className="section-title"><div><small>PLAY YOUR WAY</small><h2>Choose your match</h2></div><span>● Local preview</span></div>
        <section className="modes">
          <button className={mode === 'practice' ? 'mode selected' : 'mode'} onClick={() => selectMode('practice')}><Keyboard/><small>WARM UP</small><h3>Solo practice</h3><p>Sharpen your accuracy and build a new personal best.</p><b>Start practicing ↗</b></button>
          <button className={mode === 'race' ? 'mode selected' : 'mode'} onClick={() => selectMode('race')}><Users/><small>2–8 PLAYERS</small><h3>Live race</h3><p>Line up at the starting grid and race to the finish.</p><b>Enter race ↗</b></button>
          <button className={mode === 'duel' ? 'mode selected' : 'mode'} onClick={() => selectMode('duel')}><Swords/><small>HEAD TO HEAD</small><h3>1v1 duel</h3><p>Challenge a rival and settle it in a typing showdown.</p><b>Find opponent ↗</b></button>
        </section>

        <section className="content-grid">
          <div className="typing-card">
            <div className="card-heading"><div><small>{mode === 'practice' ? 'THE PRACTICE ROOM' : mode === 'race' ? 'LIVE RACE' : 'DUEL ARENA'}</small><h2>{mode === 'practice' ? 'Ready, set, type.' : mode === 'race' ? 'Race lobby' : 'Head-to-head'}</h2></div><div className="controls"><div className="durations">{([15, 30, 60] as Duration[]).map(value => <button key={value} className={duration === value ? 'chosen' : ''} onClick={() => {setDuration(value);setRemaining(value);reset()}}>{value}s</button>)}</div><button className="icon-button" onClick={() => reset(true)} aria-label="New passage"><RotateCcw size={16}/></button></div></div>
            <div className="settings"><span>QUEUE</span><button onClick={() => setRanked(value => !value)}>{ranked ? 'Ranked' : 'Casual'}⌄</button><span>LANGUAGE</span><b>English</b><span>DIFFICULTY</span><b>Standard</b></div>
            {mode !== 'practice' && <div className="backend-note"><Users size={16}/> Multiplayer matchmaking is not connected yet. This screen is ready for the live server integration.</div>}
            <div className="typing-area">
              <div className="metrics"><span><Timer size={15}/>{remaining}s</span><span>{wpm} WPM</span><span>{accuracy}% ACC</span><span>{errors} ERR</span></div>
              <div className="progress"><div style={{width: progress + '%'}}/></div>
              <div className="words">{target.split('').map((char, index) => <span key={index} className={index < typed.length ? typed[index] === char ? 'correct' : 'incorrect' : index === typed.length ? 'cursor' : ''}>{char === ' ' ? '\u00a0' : char}</span>)}</div>
              <textarea value={typed} onChange={event => onType(event.target.value)} onKeyDown={event => {if (event.key === 'Tab') {event.preventDefault();reset(true)}}} spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Type the displayed passage" placeholder="Start typing here…"/>
              {!started && !complete && <div className="hint">start typing to begin · press <kbd>tab</kbd> for a new passage</div>}
              {complete && <div className="result"><small>TEST COMPLETE</small><strong>{wpm} <i>WPM</i></strong><span>{accuracy}% accuracy · {errors} errors</span><button onClick={() => reset(true)}>Try another <RotateCcw size={14}/></button></div>}
            </div>
            <div className="typing-footer"><span>{complete ? 'Run complete. Keep building consistency.' : started ? 'Keep going — accuracy comes first.' : 'Ready when you are.'}</span><button onClick={() => document.querySelector('textarea')?.focus()}>{mode === 'practice' ? 'Focus typing' : 'Join queue'} <ArrowRight size={15}/></button></div>
          </div>

          <aside>
            <div className="rank-card"><div className="aside-label">YOUR COMPETITIVE STATUS <Crown size={16}/></div><div className="medal"><Medal size={28}/></div><h3>Unranked</h3><p>Complete your first ranked match to earn a place on the ladder.</p><div className="placement"><span>PLACEMENT PROGRESS</span><b>0 / 5 matches</b></div><div className="rank-bar"><span/></div><button onClick={() => {setMode('duel');setRanked(true);reset()}}>Start placements <ArrowRight size={14}/></button></div>
            <div className="daily-card"><small>DAILY CHALLENGE</small><h3>Accuracy first.</h3><p>Finish a 30-second test with at least 97% accuracy.</p><div><Target size={14}/> Reward: 150 XP <span>0 / 1</span></div></div>
          </aside>
        </section>

        <section className="leaderboard" id="leaderboard"><div className="section-title"><div><small>THE GLOBAL ARENA</small><h2>Top typists</h2></div><span>Preview data</span></div><div className="leader-head"><span>RANK</span><span>PLAYER</span><span>RATING</span><span>PEAK WPM</span><span>WIN RATE</span></div>{[['01','keymaster','2,840','168','91%'],['02','typeghost','2,765','159','87%'],['03','rapidrabbit','2,691','154','84%'],['04','syntaxx','2,612','149','82%']].map((row,index) => <div className="leader-row" key={row[1]}><span>#{row[0]}</span><b>{row[1]}</b><strong>{row[2]}</strong><span>{row[3]} WPM</span><span>{row[4]}</span></div>)}</section>
        <p className="prototype-note">Solo practice is local. Online accounts, matchmaking and match results are handled by the separate server panel below.</p>
        <OnlinePanel />
      </main>
      <footer><b>monkeytype<span>competitive</span></b><span>Built for the love of the keystroke.</span><span>v0.1.0</span></footer>
    </div>
  )
}