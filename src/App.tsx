import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Keyboard, RotateCcw, Swords, Timer, Users, Sun, Moon } from 'lucide-react'
import OnlinePanel from './OnlinePanel'

type Mode = 'practice' | 'race' | 'duel'
type Duration = 15 | 30 | 60

const passages = [
  'Great things are done by a series of small things brought together. Focus on the next word, keep your rhythm steady, and let accuracy lead the way.',
  'The fastest typists are not always the ones who rush. Consistency, calm decisions, and clean keystrokes build speed that lasts.',
  'Every match is a new opportunity to improve. Read ahead, trust your muscle memory, and keep moving when a sentence gets difficult.',
  'A quiet mind and a steady rhythm can take you further than a frantic burst of speed. Accuracy is the foundation of consistency.'
]

export default function App() {
  const [mode, setMode] = useState<Mode>('practice')
  const [duration, setDuration] = useState<Duration>(30)
  const [passageIndex, setPassageIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [started, setStarted] = useState(false)
  const [remaining, setRemaining] = useState<number>(30)
  const [finished, setFinished] = useState(false)
  const [punctuation, setPunctuation] = useState(false)
  const [numbers, setNumbers] = useState(false)
  const [lightTheme, setLightTheme] = useState(false)

  const target = useMemo(() => {
    let words = passages[passageIndex].split(' ')
    if (punctuation) words = words.map((word, index) => index % 7 === 3 ? word + ',' : word)
    if (numbers) words = words.map((word, index) => index % 9 === 5 ? String((passageIndex + 3) * (index + 11)) : word)
    return (words.join(' ') + ' ').repeat(4).trim()
  }, [passageIndex, punctuation, numbers])
  const correct = typed.split('').filter((char, index) => char === target[index]).length
  const errors = typed.length - correct
  const accuracy = typed.length ? Math.round(correct / typed.length * 100) : 100
  const elapsed = duration - remaining
  const wpm = elapsed > 0 ? Math.round(correct / 5 / (elapsed / 60)) : 0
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

  function chooseMode(next: Mode) {
    setMode(next)
    reset()
  }

  function onType(value: string) {
    if (complete) return
    if (value.length && !started) setStarted(true)
    setTyped(value.slice(0, target.length))
    if (value.length >= target.length) setFinished(true)
  }

  function focusTyping() {
    document.querySelector<HTMLTextAreaElement>('.typing-area textarea')?.focus()
  }

  return <div className={'shell monkey-shell' + (lightTheme ? ' light-theme' : '')}>
    <header className="topbar monkey-topbar">
      <a className="brand" href="#"><Keyboard size={19}/><span>monkeytype<span className="brand-green">competitive</span></span></a>
      <nav className="monkey-nav">
        <button className={mode === 'practice' ? 'nav-active' : ''} onClick={() => chooseMode('practice')}>test</button>
        <button className={mode === 'race' ? 'nav-active' : ''} onClick={() => chooseMode('race')}>race</button>
        <button className={mode === 'duel' ? 'nav-active' : ''} onClick={() => chooseMode('duel')}>duel</button>
        <a href="#online">leaderboard</a>
      </nav>
      <div className="monkey-header-actions"><a className="monkey-account" href="#online">account</a><button className="theme-toggle" onClick={() => setLightTheme(value => !value)} aria-label="Toggle theme">{lightTheme ? <Moon size={16}/> : <Sun size={16}/>}</button></div>
    </header>
    <main className="monkey-main">
      <div className="monkey-settings">
        <div className="setting-cluster"><span>time</span>{([15, 30, 60] as Duration[]).map(value => <button key={value} className={duration === value ? 'active' : ''} onClick={() => { setDuration(value); setRemaining(value); reset() }}>{value}</button>)}</div>
        <i/>
        <div className="setting-cluster"><span>language</span><button className="active">english</button></div>
        <i/>
        <div className="setting-cluster"><span>mode</span><button className={mode === 'practice' ? 'active' : ''} onClick={() => chooseMode('practice')}>practice</button><button className={mode === 'race' ? 'active' : ''} onClick={() => chooseMode('race')}>race</button><button className={mode === 'duel' ? 'active' : ''} onClick={() => chooseMode('duel')}>1v1</button></div>
        <i/>
        <div className="setting-cluster modifiers"><button className={punctuation ? 'active' : ''} onClick={() => { setPunctuation(value => !value); reset() }}>punctuation</button><button className={numbers ? 'active' : ''} onClick={() => { setNumbers(value => !value); reset() }}>numbers</button></div>
      </div>
      <section className="monkey-test">
        <div className="monkey-test-meta">
          <span className="mode-indicator"><b/> {mode === 'practice' ? 'solo practice' : mode === 'race' ? 'live race · join below' : '1v1 duel · join below'}</span>
          <div className="monkey-stats"><span><Timer size={14}/>{remaining}</span><span>{wpm} wpm</span><span>{accuracy}% acc</span><span>{errors} errors</span></div>
        </div>
        <div className="typing-area monkey-typing-area" onClick={focusTyping}>
          <div className="words">{target.split('').map((char, index) => <span key={index} className={index < typed.length ? typed[index] === char ? 'correct' : 'incorrect' : index === typed.length ? 'cursor' : ''}>{char === ' ' ? '\u00a0' : char}</span>)}</div>
          <textarea value={typed} onChange={event => onType(event.target.value)} onKeyDown={event => { if (event.key === 'Tab') { event.preventDefault(); reset(true) } if (event.key === 'Enter' && !started) { event.preventDefault(); focusTyping() } }} spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Type the displayed passage"/>
          {!started && !complete && <div className="monkey-hint">start typing to begin · tab to restart</div>}
          {complete && <div className="result monkey-result"><small>test complete</small><strong>{wpm} <i>wpm</i></strong><span>{accuracy}% accuracy · {errors} errors</span><button onClick={() => reset(true)}>next test <RotateCcw size={14}/></button></div>}
        </div>
        <div className="monkey-test-footer"><button onClick={() => reset(true)} aria-label="Restart test"><RotateCcw size={15}/></button><span>tab — restart test</span><button onClick={focusTyping}><Keyboard size={14}/> focus</button></div>
      </section>
      <div className="monkey-online-prompt"><span>{mode === 'practice' ? 'want a challenge?' : mode === 'race' ? 'race other typists' : 'challenge a rival'}</span><button onClick={() => document.querySelector('#online')?.scrollIntoView({ behavior: 'smooth' })}>{mode === 'practice' ? 'play online' : mode === 'race' ? 'find a race' : 'find a duel'} <ArrowRight size={14}/></button></div>
      <section className="monkey-competition" id="online"><div className="competition-heading"><div><small>COMPETITIVE</small><h2>Play with other typists</h2><p>Queue for a live race or a ranked 1v1 duel.</p></div><div className="competition-icons"><Users size={17}/><Swords size={17}/></div></div><OnlinePanel /></section>
    </main>
    <footer className="monkey-footer"><b>monkeytype<span>competitive</span></b><span>built for the love of the keystroke</span></footer>
  </div>
}
