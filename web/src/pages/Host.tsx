import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { usePoll } from '../lib/usePoll'
import { store } from '../lib/storage'
import type { AnswerRow, HostView, ScoreRow } from '../lib/types'
import { Avatar, ErrorBox, QR, Waking, Wordmark, letter, letterColor, AVATARS } from '../components/bits'

function Top({ v }: { v: HostView }) {
  return (
    <div className="host-top">
      <div className="row">
        <Wordmark />
        {v.status !== 'lobby' && <span className="pill">Round {v.round} &middot; x{v.multiplier} points</span>}
      </div>
      <div className="muted" style={{ fontSize: 22 }}>
        {v.status === 'bluffing' || v.status === 'guessing' || v.status === 'reveal'
          ? `Question ${v.turn_index + 1} of ${v.turn_count} · ${v.status}`
          : v.quiz_title}
      </div>
    </div>
  )
}

function Bars({ rows, gifted = [] }: { rows: ScoreRow[]; gifted?: string[] }) {
  const max = Math.max(1, ...rows.map((r) => r.score))
  return (
    <div className="bars">
      {rows.map((r, i) => (
        <div className="bar-row" key={r.player_id}>
          <div className="rk" style={i === 0 ? { color: 'var(--yellow)' } : undefined}>{r.rank}</div>
          <div className="nm">{r.nickname}{gifted.includes(r.player_id) && ' 🎁'}</div>
          <div className="track"><div className="fill" style={{ width: `${(r.score / max) * 100}%`, background: letterColor(AVATARS.indexOf(r.avatar as never)) }} /></div>
          <div className="sc">{r.score}</div>
        </div>
      ))}
    </div>
  )
}

/**
 * The TV never scrolls as a whole: this area scrolls by hand when its content does not fit,
 * shows a "More below" hint while there is more, and leaves the host's buttons pinned below it.
 */
function ScrollArea({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 8)
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [])
  return (
    <div className="scroll-wrap">
      <div className="scroll-area" ref={ref}><div>{children}</div></div>
      {more && (
        <button className="more-below" onClick={() => ref.current?.scrollBy({ top: ref.current.clientHeight * 0.8, behavior: 'smooth' })}>
          More below &darr;
        </button>
      )}
    </div>
  )
}

/** Fewer, bigger cards for a few short answers; more columns and a smaller (never tiny) font as text grows. */
function gridStyle(answers: AnswerRow[]) {
  const total = answers.reduce((n, a) => n + (a.text?.length ?? 0), 0)
  const longest = Math.max(0, ...answers.map((a) => a.text?.length ?? 0))
  const cols = answers.length <= 4 || longest > 160 ? 2 : 3
  const size = total < 400 ? 34 : total < 1500 ? 28 : 24
  return { '--cols': cols, '--answer-size': `${size}px` } as CSSProperties
}

/** A quiz picture by URL; a broken link shows nothing rather than a broken-image icon on the TV. */
function Pic({ src, className }: { src?: string | null; className: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return null
  return <img className={className} src={src} alt="" onError={() => setBroken(true)} />
}

type RevealStep = { kind: 'nobody'; rows: AnswerRow[] } | { kind: 'one'; row: AnswerRow }
const picks = (a: AnswerRow) => a.picked_by?.length ?? 0
const likesOf = (a: AnswerRow) => a.likes ?? 0

/**
 * The reveal in steps: first every bluff nobody picked or liked, together; then each other bluff
 * on its own, fewest picks first (then fewest likes); the real answer last.
 */
function revealSteps(rows: AnswerRow[]): RevealStep[] {
  const bluffs = rows.filter((a) => !a.is_correct)
  const nobody = bluffs.filter((a) => !picks(a) && !likesOf(a))
  const rest = bluffs
    .filter((a) => picks(a) || likesOf(a))
    .sort((a, b) => picks(a) - picks(b) || likesOf(a) - likesOf(b) || a.position - b.position)
  return [
    ...(nobody.length ? [{ kind: 'nobody', rows: nobody } as const] : []),
    ...[...rest, ...rows.filter((a) => a.is_correct)].map((row) => ({ kind: 'one', row }) as const),
  ]
}

/** The host clicks through the steps; the last one shows the turn's points and the server "next". */
function Reveal({ v, done }: { v: HostView; done: ReactNode }) {
  const steps = revealSteps(v.answers ?? [])
  const [i, setI] = useState(0)
  const at = Math.max(0, Math.min(i, steps.length - 1))
  const step = steps[at]
  const last = at >= steps.length - 1
  const avatarOf = (n: string) => v.players.find((p) => p.nickname === n)?.avatar ?? 'coral'
  const pts = (a: AnswerRow) => {
    const picked = a.picked_by ?? []
    if (a.is_correct) return picked.length ? `+${1000 * v.multiplier} each` : ''
    const owners = (a.owners ?? []).filter((o) => !picked.includes(o))
    if (!picked.length || !(a.owners ?? []).length) return ''
    if (!owners.length) return 'own pick: 0'
    return `${owners.join(', ')} +${Math.round((picked.length * 500 * v.multiplier) / (a.owners ?? []).length)}`
  }
  const bluffBy = (a: AnswerRow) => (a.owners?.length ? `bluff by ${a.owners.join(', ')}` : 'bluff')

  return (
    <>
      <h1 className="host-title" style={{ fontSize: 'clamp(30px,3.6vw,44px)' }}>{v.question?.text}</h1>
      <ScrollArea key={`r${v.step}-${at}`}>
        {step?.kind === 'nobody' && (
          <div className="reveal-stack">
            <h2 className="reveal-head">Nobody fell for these</h2>
            {step.rows.map((a) => (
              <div className="reveal-row" key={a.id}>
                <div className="txt">{a.text}<span className="tag">{bluffBy(a)}</span></div>
              </div>
            ))}
          </div>
        )}
        {step?.kind === 'one' && (() => {
          const a = step.row
          const picked = a.picked_by ?? []
          const long = (a.text?.length ?? 0) > 120
          return (
            <div className={`reveal-card ${a.is_correct ? 'correct' : ''}`}>
              <div className="body">
              <div className="tag">{a.is_correct ? 'THE REAL ANSWER' : bluffBy(a)}</div>
              {v.gift?.answer_id === a.id && <div className="gift">🎁 A gift for {v.gift.nickname}!</div>}
              <div className="txt" style={long ? { fontSize: 'clamp(28px,3vw,40px)' } : undefined}>{a.text}</div>
              <div className="who">
                {picked.length ? (
                  <>
                    <span>{a.is_correct ? 'Got it:' : 'Fooled:'}</span>
                    {picked.map((n) => <span className="picker" key={n}><Avatar name={n} color={avatarOf(n)} />{n}</span>)}
                  </>
                ) : (
                  <span>{a.is_correct ? 'Nobody got it' : 'Nobody picked it'}</span>
                )}
              </div>
              {(pts(a) || !!likesOf(a)) && (
                <div className="row">
                  {pts(a) && <span className="pts">{pts(a)}</span>}
                  {!!likesOf(a) && <span className="pill">{likesOf(a)} like{likesOf(a) > 1 ? 's' : ''}</span>}
                </div>
              )}
              </div>
              {a.is_correct && <Pic key={v.reveal_image_url} src={v.reveal_image_url} className="pic" />}
            </div>
          )
        })()}
      </ScrollArea>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="muted" style={{ fontSize: 20 }}>
          {last
            ? v.players.filter((p) => v.turn_points?.[p.id]).map((p) => `${p.nickname} +${v.turn_points?.[p.id]}`).join(' · ') || 'No points this time'
            : `${at + 1} of ${steps.length}`}
        </div>
        <div className="row">
          {at > 0 && <button className="btn small ghost" onClick={() => setI(at - 1)}>Back</button>}
          {last ? done : <button className="btn small" onClick={() => setI(at + 1)}>Next</button>}
        </div>
      </div>
    </>
  )
}

/** Bluffing: a long question gets a smaller font so the "who's in" panel stays on screen. */
const questionSize = (text = '') => (text.length > 200 ? 'clamp(32px,3.6vw,48px)' : text.length > 100 ? 'clamp(36px,4.6vw,64px)' : undefined)

export function HostGame() {
  const { code = '' } = useParams()
  const token = store.hostToken(code)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const polls = useRef(0)
  const { data: v, error: pollErr, offline, setData, refresh } = usePoll<HostView>(
    (prev) => {
      // A 304 when nothing changed; every 4th poll is a full read for the connection dots.
      polls.current += 1
      return api.hostState(code, token ?? '', prev && polls.current % 4 !== 0 ? prev.version : undefined)
    },
    1500,
    !!token,
  )

  if (!token) return <main className="page"><Wordmark /><h1>Not your game</h1><p className="muted">This browser is not the host of {code.toUpperCase()}.</p></main>
  if (pollErr && !v) return <main className="page"><Wordmark /><ErrorBox message={pollErr.message} /></main>
  if (!v) return <main className="page"><Waking offline={offline} /><p className="muted">Loading&hellip;</p></main>

  const act = async (action: 'start' | 'next' | 'reveal' | 'end') => {
    if (busy) return
    setBusy(action)
    setError(null)
    try {
      setData(await api.hostAction(code, token, action, v.step))
    } catch (e) {
      if (e instanceof ApiError && e.code === 'stale_version') refresh()
      else setError(e instanceof ApiError ? e.message : 'Cannot reach the server')
    } finally {
      setBusy(null)
    }
  }

  const kick = (id: string) => api.kick(code, token, id).catch(() => undefined)
  /** Host buttons look pressed at once and cannot be clicked twice; the screen changes when the server answers. */
  const actBtn = (action: 'start' | 'next' | 'reveal', label: string, extra = false) => (
    <button className={`btn ${extra ? '' : 'small'} ${busy === action ? 'pressed' : ''}`} disabled={!!busy} aria-busy={busy === action} onClick={() => act(action)}>
      {label}
    </button>
  )

  return (
    <main className={`host ${v.status === 'lobby' ? '' : 'fixed'}`}>
      <Waking offline={offline} />
      <Top v={v} />
      <ErrorBox message={error} />

      {v.status === 'lobby' && (
        <>
          <div className="lobby">
            <div className="lobby-left">
              <h1>Scan to<br />join the game</h1>
              <p className="muted" style={{ fontSize: 26, maxWidth: 520 }}>Point your phone camera at the code. Pick a nickname. No account needed.</p>
              <div className="row">
                <span className="muted" style={{ fontSize: 22 }}>Or open {new URL(v.join_url).host} and enter</span>
                <span className="code-box">{v.code}</span>
              </div>
            </div>
            <QR value={v.join_url} label={`QR code to join game ${v.code}`} />
          </div>
          <div className="panel">
            <div className="panel-row">
              <div><div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 44, lineHeight: 1 }}>{v.players.length}</div><div className="muted">players in</div></div>
              <div className="chips">
                {v.players.map((p) => (
                  <span className={`chip ${p.connected ? '' : 'away'}`} key={p.id}>
                    <Avatar name={p.nickname} color={p.avatar} />{p.nickname}
                    <button aria-label={`Remove ${p.nickname}`} onClick={() => kick(p.id)}>&times;</button>
                  </span>
                ))}
              </div>
              {v.players.length < 2 ? <button className="btn" disabled>Start game</button> : actBtn('start', 'Start game', true)}
            </div>
            {v.players.length < 2 && <p className="muted">Need at least 2 players.</p>}
          </div>
        </>
      )}

      {v.status === 'bluffing' && (
        <>
          <ScrollArea key={`b${v.step}`}>
            <div className="q-with-pic" style={{ minHeight: '100%' }}>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20, flex: '1 1 0', minWidth: 0 }}>
                <div className="eyebrow" style={{ fontSize: 24 }}>Make up a believable answer</div>
                <h1 className="host-title" style={{ fontSize: questionSize(v.question?.text) }}>{v.question?.text}</h1>
              </div>
              <Pic key={v.question?.image_url} src={v.question?.image_url} className="q-pic" />
            </div>
          </ScrollArea>
          <div className="panel">
            <div className="panel-row"><strong style={{ fontSize: 22 }}>{v.bluffed_count} of {v.player_count} have bluffed</strong></div>
            <div className="panel-row">
              <div className="chips">
                {v.players.map((p) => (
                  <span className={`chip ${p.has_bluffed ? 'done' : ''}`} key={p.id}><Avatar name={p.nickname} color={p.avatar} />{p.nickname} &middot; {p.has_bluffed ? 'in' : 'thinking'}</span>
                ))}
              </div>
              {actBtn('next', v.turn_index + 1 < v.turn_count ? 'Next question' : 'Start guessing')}
            </div>
          </div>
        </>
      )}

      {v.status === 'guessing' && (
        <>
          <div className="q-with-pic">
            <h1 className="host-title" style={{ fontSize: 'clamp(32px,4vw,52px)', flex: '1 1 0', minWidth: 0 }}>{v.question?.text}</h1>
            <Pic key={v.question?.image_url} src={v.question?.image_url} className="q-pic small" />
          </div>
          <ScrollArea key={`g${v.step}`}>
            <div className="answer-grid" style={gridStyle(v.answers ?? [])}>
              {v.answers?.map((a, i) => (
                <div className="answer-card" key={a.id}><span className="letter" style={{ background: letterColor(i) }}>{letter(i)}</span><span>{a.text}</span></div>
              ))}
            </div>
          </ScrollArea>
          <div className="row">
            <div className="progress"><div style={{ width: `${(v.guessed_count / Math.max(1, v.player_count)) * 100}%` }} /></div>
            <strong style={{ fontSize: 22 }}>{v.guessed_count} of {v.player_count} guessed</strong>
            {actBtn('reveal', 'Reveal')}
          </div>
        </>
      )}

      {v.status === 'reveal' && (
        <Reveal key={`${v.round}-${v.turn_index}`} v={v} done={actBtn('next', v.turn_index + 1 < v.turn_count ? 'Next question' : 'Scoreboard')} />
      )}

      {(v.status === 'scoreboard' || v.status === 'finished') && (
        <>
          <h1 style={{ fontSize: 'clamp(48px,7vw,72px)' }}>{v.status === 'finished' ? 'Final scores' : `End of round ${v.round}`}</h1>
          <ScrollArea key={`s${v.step}`}><Bars rows={v.scoreboard ?? []} gifted={v.gifted} /></ScrollArea>
          {v.status === 'scoreboard' && (
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted" style={{ fontSize: 20 }}>{v.has_next_round ? `Round ${v.round + 1} multiplies every point by ${v.round + 1}.` : 'That was the last round.'}</span>
              {actBtn('next', v.has_next_round ? `Start round ${v.round + 1}` : 'Final scores')}
            </div>
          )}
          {v.status === 'finished' && <a className="btn small" style={{ alignSelf: 'flex-start' }} href="/host">Play again</a>}
        </>
      )}
      {v.status !== 'lobby' && v.status !== 'finished' && (
        <button className="btn small ghost" style={{ alignSelf: 'flex-start' }} onClick={() => confirm('End the game now?') && act('end')}>End game</button>
      )}
    </main>
  )
}
