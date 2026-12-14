import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { usePoll } from '../lib/usePoll'
import { store, type StoredPlayer } from '../lib/storage'
import type { MeView, Roster } from '../lib/types'
import { AVATARS, Avatar, ErrorBox, Waking, Wordmark } from '../components/bits'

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
      <div><div className="eyebrow">Game {code.toUpperCase()}</div><h1 className="phone-h1" style={{ marginTop: 8 }}>What should we call you?</h1></div>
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

function Game({ code, me, onLost }: { code: string; me: StoredPlayer; onLost: () => void }) {
  const { data: v, error, offline, refresh } = usePoll<MeView>((prev) => api.me(code, me.token, prev?.version), 2000)
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const turnId = v?.question?.id

  useEffect(() => {
    if (error && (error.status === 401 || error.status === 403)) {
      if (error.status === 401) store.clearPlayer(code)
      onLost()
    }
  }, [error, code, onLost])

  useEffect(() => {
    setText(v?.my_bluff ?? '')
    setPick(null)
    setMsg(null)
    // reset the draft when the question changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnId])

  if (error?.status === 403) return <main className="phone"><Wordmark /><h1 className="phone-h1">You were removed from this game.</h1></main>
  if (!v) return <main className="phone"><Waking offline={offline} /><p className="muted">Loading&hellip;</p></main>

  const run = async (fn: () => Promise<unknown>) => {
    setMsg(null)
    try {
      await fn()
      await refresh()
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Cannot reach the server')
    }
  }

  const top = (
    <div className="phone-top">
      <div className="who"><Avatar name={v.me.nickname} color={v.me.avatar} />{v.me.nickname}</div>
      <div className="pts">{v.me.score} pts</div>
    </div>
  )

  if (v.status === 'reveal' && v.turn_result) {
    const r = v.turn_result
    const good = r.points > 0
    return (
      <main className={`phone ${good ? 'result-good' : ''}`} style={good ? undefined : { background: 'var(--surface)' }}>
        {top}
        <div className="grow" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
          <div className="eyebrow" style={{ color: good ? 'var(--ink)' : 'var(--coral)' }}>{r.was_correct ? 'Correct' : good ? 'You fooled them' : 'Not this time'}</div>
          <div className="big-points">{good ? `+${r.points}` : '0'}</div>
          <p style={{ fontSize: 22, lineHeight: 1.35 }}>The real answer was <b>{r.correct_answer}</b>.{r.from_bluffs > 0 && ` Your bluff earned ${r.from_bluffs}.`}</p>
        </div>
        <div className="rank-card"><span>Your rank</span><strong>{v.me.rank}{ordinal(v.me.rank)} of {v.player_count}</strong></div>
        <p style={{ textAlign: 'center', fontWeight: 700 }}>Waiting for the host&hellip;</p>
      </main>
    )
  }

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
            <textarea id="bluff" className="input" rows={3} maxLength={80} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="row muted" style={{ justifyContent: 'space-between', fontSize: 15 }}><span>Make it believable. Do not type the real one.</span><span>{text.length}/80</span></div>
          </div>
          <ErrorBox message={msg} />
          <div className="grow" />
          <button className="btn block" disabled={!text.trim() || text.trim() === v.my_bluff} onClick={() => run(() => api.bluff(code, me.token, text))}>
            {v.my_bluff ? 'Update bluff' : 'Lock in bluff'}
          </button>
          <p className="muted" style={{ textAlign: 'center' }}>{v.my_bluff ? `Locked in: "${v.my_bluff}". You can change it until the host moves on.` : 'You can change it until the host moves on'}</p>
        </>
      )}

      {v.status === 'guessing' && v.answers && (
        <>
          <h1 className="phone-h1" style={{ fontSize: 30 }}>{v.question?.text}</h1>
          <div className="eyebrow">{v.my_guess ? 'Locked in. You can still change it.' : 'Which one is real?'}</div>
          <ErrorBox message={msg} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {v.answers.map((a) => {
              const liked = v.my_likes.includes(a.id)
              const chosen = (pick ?? v.my_guess) === a.id
              return (
                <div className="answer-row" key={a.id}>
                  <button className={`answer-btn ${chosen ? 'picked' : ''}`} aria-pressed={chosen} onClick={() => setPick(a.id)}>{a.text}</button>
                  <button className={`like-btn ${liked ? 'on' : ''}`} aria-pressed={liked} aria-label={`Like ${a.text}`} onClick={() => run(() => api.like(code, me.token, a.id, !liked))}>{liked ? 'Liked' : 'Like'}</button>
                </div>
              )
            })}
          </div>
          <div className="grow" />
          {(() => {
            const chosen = pick ?? v.my_guess
            const text = v.answers.find((a) => a.id === chosen)?.text
            const locked = !!chosen && chosen === v.my_guess
            return (
              <button className="btn block" disabled={!chosen || locked} onClick={() => run(async () => { await api.guess(code, me.token, chosen!); setPick(null) })}>
                {!chosen ? 'Pick an answer' : locked ? `Locked in: ${text}` : `Lock in: ${text}`}
              </button>
            )
          })()}
        </>
      )}

      {v.status === 'reveal' && <p className="muted">Look at the big screen&hellip;</p>}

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
      {(v.status === 'bluffing' || v.status === 'guessing') && v.my_bluff === null && v.status === 'guessing' && null}
    </main>
  )
}

const ordinal = (n: number | null) => {
  if (!n) return ''
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return s[(v - 20) % 10] || s[v] || s[0]
}

export function Play() {
  const { code = '' } = useParams()
  const [me, setMe] = useState<StoredPlayer | null>(() => store.player(code))
  if (!me) return <Join code={code} onJoined={setMe} />
  return <Game key={me.id + me.token} code={code} me={me} onLost={() => setMe(null)} />
}
