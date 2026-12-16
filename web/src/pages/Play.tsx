import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { usePoll } from '../lib/usePoll'
import { useSender } from '../lib/useSender'
import { store, type StoredPlayer } from '../lib/storage'
import type { MeView, Roster } from '../lib/types'
import { AVATARS, Avatar, ErrorBox, Waking, Wordmark, letter, letterColor } from '../components/bits'

function Join({ code, onJoined }: { code: string; onJoined: (p: StoredPlayer) => void }) {
  const [nick, setNick] = useState(store.lastNickname() ?? '')
  const [avatar, setAvatar] = useState<string>(AVATARS[Math.floor(Math.random() * AVATARS.length)])
  const [roster, setRoster] = useState<Roster | null>(null)
  const [showRoster, setShowRoster] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let alive = true
    const load = () =>
      api.roster(code).then(
        (r) => alive && (setRoster(r), setOffline(false)),
        (e) => {
          if (!alive) return
          if (e instanceof ApiError) setFatal(e.message)
          else (setOffline(true), setTimeout(load, 4000))
        },
      )
    load()
    return () => {
      alive = false
    }
  }, [code])

  const finish = (r: { player: { id: string; nickname: string; avatar: string }; player_token: string }) => {
    const p = { id: r.player.id, token: r.player_token, nickname: r.player.nickname, avatar: r.player.avatar }
    store.setPlayer(code, p)
    onJoined(p)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      store.setLastNickname(nick)
      finish(await api.join(code, nick, avatar))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'nickname_taken') setShowRoster(true)
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
    } finally {
      setBusy(false)
    }
  }

  const reclaim = async (id: string) => {
    try {
      finish(await api.reclaim(code, id))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
    }
  }

  if (fatal) return <main className="phone"><Wordmark /><h1 className="phone-h1">Hmm.</h1><ErrorBox message={fatal} /></main>

  if (showRoster)
    return (
      <main className="phone">
        <Wordmark />
        <div><div className="eyebrow">Game {code.toUpperCase()}</div><h1 className="phone-h1" style={{ marginTop: 8 }}>Which one is you?</h1></div>
        <p className="muted">Tap your name to get back in. The old phone stops being you.</p>
        <ErrorBox message={error} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {roster?.players.map((p) => (
            <button className="pick-row" key={p.id} onClick={() => reclaim(p.id)}><Avatar name={p.nickname} color={p.avatar} />{p.nickname}</button>
          ))}
        </div>
        <div className="grow" />
        <button className="btn ghost block" onClick={() => { setShowRoster(false); setError(null) }}>None of these, I am new</button>
      </main>
    )

  return (
    <main className="phone">
      <Wordmark />
      <Waking offline={offline} />
      <div><div className="eyebrow">Game {code.toUpperCase()}</div><h1 className="phone-h1" style={{ marginTop: 8 }}>Fill in your name</h1></div>
      <form style={{ display: 'contents' }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="nick">Nickname</label>
          <input id="nick" className="input" value={nick} maxLength={16} autoComplete="off" autoFocus onChange={(e) => setNick(e.target.value)} />
        </div>
        <div className="field">
          <label>Pick a colour</label>
          <div className="swatches">
            {AVATARS.map((c) => (
              <button type="button" key={c} aria-label={c} aria-pressed={avatar === c} className={`swatch ${c} ${avatar === c ? 'on' : ''}`} onClick={() => setAvatar(c)} />
            ))}
          </div>
        </div>
        <ErrorBox message={error} />
        <div className="grow" />
        <p className="muted">No account. This phone remembers you, so if you close the tab you can walk straight back in.</p>
        <button className="btn block" disabled={busy || !nick.trim()}>Join game</button>
      </form>
      {!!roster?.players.length && (
        <button className="btn ghost block small" onClick={() => setShowRoster(true)}>Already playing? Find your name</button>
      )}
    </main>
  )
}

const ANSWER_MAX = 400
/** The server sets how often phones poll (`POLL_MS` on the API), so it can be raised under load. */
const phonePollMs = (v: MeView | null) => Math.min(Math.max(v?.poll_ms ?? 2000, 1000), 10000)

function Game({ code, me, onLost }: { code: string; me: StoredPlayer; onLost: () => void }) {
  const { data: v, error, offline, refresh } = usePoll<MeView>((prev) => api.me(code, me.token, prev?.version), phonePollMs)
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const turnId = v?.question?.id
  const scope = `${v?.status}:${turnId}`
  const sender = useSender(scope, refresh, setMsg)

  useEffect(() => {
    if (error && (error.status === 401 || error.status === 403)) {
      if (error.status === 401) store.clearPlayer(code)
      onLost()
    }
  }, [error, code, onLost])

  useEffect(() => {
    setText(v?.my_bluff ?? '')
    setMsg(null)
    // reset the draft when the question or phase changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope])

  // The bluff box grows with its text. Measured again once the web font is in (it changes the wrapping).
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
    }
    fit()
    let alive = true
    document.fonts?.ready.then(() => alive && fit())
    window.addEventListener('resize', fit)
    return () => {
      alive = false
      window.removeEventListener('resize', fit)
    }
  }, [text, v?.status])

  if (error?.status === 403) return <main className="phone"><Wordmark /><h1 className="phone-h1">You were removed from this game.</h1></main>
  if (!v) return <main className="phone"><Waking offline={offline} /><p className="muted">Loading&hellip;</p></main>

  const top = (
    <div className="phone-top">
      <div className="who"><Avatar name={v.me.nickname} color={v.me.avatar} />{v.me.nickname}</div>
      {/* The score already counts this turn at the reveal; hide it so it gives nothing away. */}
      {v.status !== 'reveal' && <div className="pts">{v.me.score} pts</div>}
    </div>
  )

  // Never right/wrong on the phone: the TV reveals the answers step by step.
  if (v.status === 'reveal') {
    return (
      <main className="phone">
        {top}
        <div className="grow" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
          <div className="eyebrow">Question {v.turn_index + 1} of {v.turn_count}</div>
          <h1 className="phone-h1">Look at the big screen</h1>
        </div>
        <p style={{ textAlign: 'center', fontWeight: 700 }}>Waiting for the host&hellip;</p>
      </main>
    )
  }

  const lockedBluff = sender.get<string | null>('bluff', v.my_bluff)
  const myVote = sender.get<string | null>('vote', v.my_guess)
  const draft = text.trim()
  const isLocked = !!lockedBluff && draft === lockedBluff.trim()

  return (
    <main className="phone">
      {top}
      <Waking offline={offline} />
      {v.status === 'lobby' && (
        <>
          <h1 className="phone-h1">You are in!</h1>
          <p className="muted" style={{ fontSize: 20 }}>Look at the big screen. The game starts when the host says so. You can close this tab; scan the code again to come back.</p>
          <div className="rank-card"><span>{v.player_count} players so far</span></div>
        </>
      )}

      {v.status === 'bluffing' && v.question && (
        <>
          <div className="eyebrow">Round {v.round} &middot; Question {v.turn_index + 1} of {v.turn_count}</div>
          <h1 className="phone-h1">{v.question.text}</h1>
          <div className="field">
            <label htmlFor="bluff">Your fake answer</label>
            <textarea id="bluff" ref={box} className="input grow-box" rows={2} maxLength={ANSWER_MAX} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="muted" style={{ fontSize: 15 }}>Make it believable.</div>
          </div>
          <ErrorBox message={msg} />
          <div className="grow" />
          <button
            className={`btn block ${isLocked ? 'done' : ''}`}
            disabled={!draft || isLocked}
            onClick={() => { setMsg(null); sender.send('bluff', draft, (t) => api.bluff(code, me.token, t)) }}
          >
            {!lockedBluff ? 'Lock in bluff' : isLocked ? 'Locked in ✓' : 'Update bluff'}
          </button>
          <p className="muted" style={{ textAlign: 'center' }}>You can change it until the host moves on</p>
        </>
      )}

      {v.status === 'guessing' && v.answers && (
        <>
          <h1 className="phone-h1" style={{ fontSize: 28 }}>{v.question?.text}</h1>
          <div className="eyebrow">{myVote ? 'Voted. You can still change it.' : 'Which one is real? Read the big screen.'}</div>
          <ErrorBox message={msg} />
          <div className="vote-list">
            {v.answers.map((a, i) => {
              const liked = sender.get<boolean>(`like:${a.id}`, v.my_likes.includes(a.id))
              const voted = myVote === a.id
              return (
                <div className={`vote-row ${voted ? 'voted' : ''}`} key={a.id}>
                  <span className="letter" style={{ background: letterColor(i) }}>{letter(i)}</span>
                  <button
                    className="vote-btn"
                    aria-pressed={voted}
                    onClick={() => { setMsg(null); sender.send('vote', a.id, (id) => api.guess(code, me.token, id)) }}
                  >
                    {voted ? 'Voted ✓' : 'Vote'}
                  </button>
                  <button
                    className={`like-btn ${liked ? 'on' : ''}`}
                    aria-pressed={liked}
                    aria-label={`Like answer ${letter(i)}`}
                    onClick={() => { setMsg(null); sender.send(`like:${a.id}`, !liked, (on) => api.like(code, me.token, a.id, on)) }}
                  >
                    {liked ? '♥' : '♡'}
                  </button>
                </div>
              )
            })}
          </div>
        </>
      )}


      {(v.status === 'scoreboard' || v.status === 'finished') && (
        <>
          <h1 className="phone-h1">{v.status === 'finished' ? 'Final scores' : `End of round ${v.round}`}</h1>
          <div>
            {v.scoreboard?.map((r) => (
              <div className="board-row" key={r.player_id} style={r.player_id === v.me.id ? { color: 'var(--yellow)' } : undefined}>
                <span className="rk">{r.rank}</span><Avatar name={r.nickname} color={r.avatar} />{r.nickname}<span className="sc">{r.score}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  )
}

export function Play() {
  const { code = '' } = useParams()
  const [me, setMe] = useState<StoredPlayer | null>(() => store.player(code))
  if (!me) return <Join code={code} onJoined={setMe} />
  return <Game key={me.id + me.token} code={code} me={me} onLost={() => setMe(null)} />
}
