import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, Crown, Info, Settings, UserRound, RotateCcw, Sun, Moon, Swords, Users, ChevronDown } from 'lucide-react'
import OnlinePanel from './OnlinePanel'

type TestMode = 'time' | 'words' | 'zen' | 'quote'
type Duration = 15 | 30 | 60 | 120
type WordCount = 10 | 25 | 50 | 100

const words200 = 'the be to of and a in that have I it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us'.split(' ')
const extraWords = 'is are was were been being has had did does done said each much many very more such through where why while again before between under above around every another few same right old long great little own world still here those both place against while never always together different important system number point small large next early young high might must should found house water state group country school family hand part last child eye woman man life'.split(' ')
const quotes = ['The secret of getting ahead is getting started.','It always seems impossible until it is done.','Great things are done by a series of small things brought together.','Simplicity boils down to two steps: identify the essential, eliminate the rest.']

function makeWords(count:number, punctuation:boolean, numbers:boolean) {
  const source = [...words200, ...extraWords]
  const result = Array.from({length:count},()=>source[Math.floor(Math.random()*source.length)])
  if(numbers) for(let i=7;i<result.length;i+=13) result[i]=String(Math.floor(Math.random()*900)+100)
  if(punctuation) for(let i=5;i<result.length;i+=9) result[i]+=[',','.',';','?','!'][Math.floor(Math.random()*5)]
  return result.join(' ')
}

export default function App() {
  const [mode,setMode]=useState<TestMode>('time')
  const [duration,setDuration]=useState<Duration>(30)
  const [wordCount,setWordCount]=useState<WordCount>(50)
  const [punctuation,setPunctuation]=useState(false)
  const [numbers,setNumbers]=useState(false)
  const [typed,setTyped]=useState('')
  const [started,setStarted]=useState(false)
  const [remaining,setRemaining]=useState(30)
  const [finished,setFinished]=useState(false)
  const [prompt,setPrompt]=useState(()=>makeWords(120,false,false))
  const [quoteIndex,setQuoteIndex]=useState(0)
  const [commandOpen,setCommandOpen]=useState(false)
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [light,setLight]=useState(false)
  const [onlineOpen,setOnlineOpen]=useState(false)
  const [restartArmed,setRestartArmed]=useState(false)
  const [,setClockTick]=useState(0)
  const inputRef=useRef<HTMLTextAreaElement>(null)
  const startedAt=useRef<number|null>(null)
  const finishedAt=useRef<number|null>(null)

  const target=useMemo(()=>mode==='quote'?quotes[quoteIndex]:prompt,[mode,prompt,quoteIndex])
  const correct=typed.split('').filter((ch,i)=>ch===target[i]).length
  const errors=typed.length-correct
  const elapsed=startedAt.current ? Math.max(((finishedAt.current ?? performance.now())-startedAt.current)/1000,0.1) : 0
  const wpm=elapsed>0?Math.round(((correct/5)/(elapsed/60))*10)/10:0
  const raw=elapsed>0?Math.round(((typed.length/5)/(elapsed/60))*10)/10:0
  const accuracy=typed.length?Math.round(correct/typed.length*100):100
  const complete=finished || (mode==='words' && typed.length>=target.length)

  const reset=useCallback((next=true)=>{
    setTyped('');setStarted(false);setFinished(false);startedAt.current=null;finishedAt.current=null
    setRemaining(duration)
    if(next){if(mode==='quote')setQuoteIndex(v=>(v+1)%quotes.length);else setPrompt(makeWords(mode==='words'?wordCount:120,punctuation,numbers))}
    requestAnimationFrame(()=>inputRef.current?.focus())
  },[duration,mode,wordCount,punctuation,numbers])

  useEffect(()=>{if(!started||finished)return;const id=window.setInterval(()=>{setClockTick(value=>value+1);if(mode==='time'){const elapsedMs=startedAt.current===null?0:performance.now()-startedAt.current;const left=Math.max(0,duration-Math.floor(elapsedMs/1000));setRemaining(left);if(left===0){finishedAt.current=startedAt.current===null?performance.now():startedAt.current+duration*1000;setFinished(true)}}},100);return()=>window.clearInterval(id)},[started,finished,duration,mode])

  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key!=='Enter'&&e.key!=='Tab')setRestartArmed(false)
      if(e.key==='Escape'){e.preventDefault();setCommandOpen(v=>!v);return}
      const editing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT','SELECT','BUTTON','A'].includes(e.target.tagName))
      if(!commandOpen&&!editing&&!finished&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(e.key==='Backspace'){e.preventDefault();onType(typed.slice(0,-1));inputRef.current?.focus();return}
        if(e.key.length===1){e.preventDefault();onType(typed+e.key);inputRef.current?.focus();return}
      }
      if(e.key==='Tab'&&!commandOpen&&!editing){e.preventDefault();setRestartArmed(true);return}
      if(e.key==='Enter'&&restartArmed&&!commandOpen&&!editing){e.preventDefault();setRestartArmed(false);reset(true);return}
      if(e.key==='Enter'&&commandOpen){e.preventDefault();setCommandOpen(false);return}
      if(e.key==='Enter'&&e.target===inputRef.current&&!restartArmed){e.preventDefault();return}
      if(e.key==='Enter'&&finished){e.preventDefault();reset(true)}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[commandOpen,finished,reset,restartArmed,typed])

  useEffect(()=>{if(!onlineOpen&&!commandOpen&&!settingsOpen)requestAnimationFrame(()=>inputRef.current?.focus())},[onlineOpen,commandOpen,settingsOpen])

  useEffect(()=>{const caret=document.querySelector('.typing-text .caret');caret?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'})},[typed])

  function onType(value:string){
    if(finished)return
    if(!started&&value.length){startedAt.current=performance.now();setStarted(true)}
    const next=value.slice(0,target.length)
    setTyped(next)
    if((mode==='words'||mode==='quote')&&next.length>=target.length){finishedAt.current=performance.now();setFinished(true)}
    else if((mode==='time'||mode==='zen')&&next.length>target.length-120)setPrompt(current=>current+' '+makeWords(100,punctuation,numbers))
  }

  function setTestMode(next:TestMode){setMode(next);setTyped('');setStarted(false);setFinished(false);startedAt.current=null;finishedAt.current=null;setRemaining(duration);setPrompt(makeWords(next==='words'?wordCount:120,punctuation,numbers));if(next==='quote')setQuoteIndex(v=>(v+1)%quotes.length)}
  const chooseDuration=(v:Duration)=>{setDuration(v);setRemaining(v);setTyped('');setStarted(false);setFinished(false);startedAt.current=null}
  const chooseWords=(v:WordCount)=>{setWordCount(v);setPrompt(makeWords(v,punctuation,numbers));setTyped('');setStarted(false);setFinished(false);startedAt.current=null}

  return <div className={'app monkey-app'+(light?' light':'')}>
    <header className="header">
      <a className="logo" href="#" onClick={e=>{e.preventDefault();setOnlineOpen(false)}}><Keyboard/><span>monkeytype<span className="logo-sub">competitive</span></span></a>
      <nav className="main-nav">
        <button className={!onlineOpen?'selected':''} onClick={()=>setOnlineOpen(false)}><Keyboard/> test</button>
        <button className={onlineOpen?'selected':''} onClick={()=>setOnlineOpen(true)}><Swords/> race</button>
        <button onClick={()=>setOnlineOpen(true)}><Crown/> leaderboard</button>
        <button onClick={()=>setSettingsOpen(v=>!v)}><Settings/> settings</button>
        <button onClick={()=>setCommandOpen(true)}><Info/> about</button>
      </nav>
      <div className="header-right"><button aria-label="Toggle theme" onClick={()=>setLight(v=>!v)}>{light?<Moon/>:<Sun/>}</button><button onClick={()=>setOnlineOpen(true)} aria-label="Account"><UserRound/></button></div>
    </header>
    {onlineOpen?<main className="online-page"><div className="online-title"><small>COMPETITIVE MODE</small><h1>Race the world.</h1><p>Choose a live race, 1v1 duel, or 2v2 team match.</p></div><OnlinePanel/></main>:<main className="test-page">
      <div className="config">
        <div className="config-modes">
          <button disabled={mode==='quote'} className={punctuation?'on':''} onClick={()=>{setPunctuation(v=>!v);setPrompt(makeWords(mode==='words'?wordCount:120,!punctuation,numbers));setTyped('');setStarted(false);setFinished(false);startedAt.current=null;setRemaining(duration)}}>punctuation</button>
          <button disabled={mode==='quote'} className={numbers?'on':''} onClick={()=>{setNumbers(v=>!v);setPrompt(makeWords(mode==='words'?wordCount:120,punctuation,!numbers));setTyped('');setStarted(false);setFinished(false);startedAt.current=null;setRemaining(duration)}}>numbers</button>
          <i/>
          {(['time','words','quote','zen'] as TestMode[]).map(m=><button key={m} className={mode===m?'on':''} onClick={()=>setTestMode(m)}>{m}</button>)}
        </div>
        <div className="config-values">
          {mode==='time'&&<>{([15,30,60,120] as Duration[]).map(v=><button key={v} className={duration===v?'on':''} onClick={()=>chooseDuration(v)}>{v}</button>)}</>}
          {mode==='words'&&<>{([10,25,50,100] as WordCount[]).map(v=><button key={v} className={wordCount===v?'on':''} onClick={()=>chooseWords(v)}>{v}</button>)}</>}
          <i/><button className="language">english <ChevronDown/></button>
        </div>
      </div>
      <section className="typing-test">
        <div className="live-stats"><div className="time-left">{mode==='time'?remaining+'s':mode==='words'?typed.trim().split(/\s+/).filter(Boolean).length+'/'+wordCount:'zen'}</div><div className="live-values"><span>{wpm} wpm</span><span>{raw} raw</span><span>{accuracy}% acc</span></div></div>
        {!finished?<div className="typing-wrap" onClick={()=>inputRef.current?.focus()}>
          <div className="typing-text" aria-hidden="true">{target.split('').map((ch,i)=><span key={i} className={i<typed.length?(typed[i]===ch?'correct':'wrong'):i===typed.length?'caret':''}>{ch}</span>)}</div>
          <textarea ref={inputRef} value={typed} onChange={e=>onType(e.target.value)} spellCheck={false} autoCapitalize="off" autoComplete="off" autoCorrect="off" onPaste={e=>e.preventDefault()} aria-label="Typing test input" />
          {!started&&<div className="start-hint">click here or start typing</div>}
        </div>:<div className="results"><small>test completed</small><div className="result-grid"><div><strong>{wpm}</strong><span>wpm</span></div><div><strong>{raw}</strong><span>raw</span></div><div><strong>{accuracy}%</strong><span>accuracy</span></div><div><strong>{correct}/{errors}</strong><span>characters</span></div></div><button onClick={()=>reset(true)}>next test <span>↵</span></button></div>}
        <div className="test-actions"><button onClick={()=>reset(false)}><RotateCcw/> restart</button><span><kbd>tab</kbd> then <kbd>enter</kbd> - restart</span><span><kbd>esc</kbd> - command line</span></div>
      </section>
      <div className="test-bottom"><span>language: english</span><span>monkeytypecompetitive · ranked typing</span></div>
    </main>}
    {settingsOpen&&<div className="settings-popover"><button className="close" onClick={()=>setSettingsOpen(false)}>×</button><h2>settings</h2><p>test settings</p><label>test mode <select value={mode} onChange={e=>setTestMode(e.target.value as TestMode)}><option value="time">time</option><option value="words">words</option><option value="quote">quote</option><option value="zen">zen</option></select></label><label>theme <button onClick={()=>setLight(v=>!v)}>{light?'light':'dark'}</button></label><label>punctuation <input type="checkbox" checked={punctuation} onChange={e=>{setPunctuation(e.target.checked);setPrompt(makeWords(mode==='words'?wordCount:120,e.target.checked,numbers));setTyped('');setStarted(false);setFinished(false);startedAt.current=null;setRemaining(duration)}}/></label><label>numbers <input type="checkbox" checked={numbers} onChange={e=>{setNumbers(e.target.checked);setPrompt(makeWords(mode==='words'?wordCount:120,punctuation,e.target.checked));setTyped('');setStarted(false);setFinished(false);startedAt.current=null;setRemaining(duration)}}/></label></div>}
    {commandOpen&&<div className="command-backdrop" onClick={()=>setCommandOpen(false)}><div className="command" onClick={e=>e.stopPropagation()}><div className="command-search">⌕ <input autoFocus placeholder="type a command..." onKeyDown={e=>{if(e.key==='Escape')setCommandOpen(false)}}/></div>{[['restart test',()=>reset(false)],['next test',()=>reset(true)],['toggle punctuation',()=>{setPunctuation(v=>!v);setTyped('');setStarted(false);setFinished(false);startedAt.current=null;finishedAt.current=null;setRemaining(duration);setPrompt(makeWords(mode==='words'?wordCount:120,!punctuation,numbers))}],['toggle numbers',()=>{setNumbers(v=>!v);setTyped('');setStarted(false);setFinished(false);startedAt.current=null;finishedAt.current=null;setRemaining(duration);setPrompt(makeWords(mode==='words'?wordCount:120,punctuation,!numbers))}],['open settings',()=>setSettingsOpen(true)],['open race',()=>setOnlineOpen(true)]].map(([label,fn])=><button key={label as string} onClick={()=>{(fn as ()=>void)();setCommandOpen(false)}}>{label as string}</button>)}</div></div>}
    <footer className="footer"><span>monkeytypecompetitive</span><span>test · race · compete</span><span>built for typists</span></footer>
  </div>
}
