import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { usePoll } from '../lib/usePoll'
import { store } from '../lib/storage'
import type { HostView, ScoreRow } from '../lib/types'
import { Avatar, ErrorBox, QR, Waking, Wordmark, letterColor, AVATARS } from '../components/bits'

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

function Bars({ rows }: { rows: ScoreRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.score))
  return (
    <div className="bars">
      {rows.map((r, i) => (
        <div className="bar-row" key={r.player_id}>
          <div className="rk" style={i === 0 ? { color: 'var(--yellow)' } : undefined}>{r.rank}</div>
          <div className="nm">{r.nickname}</div>
          <div className="track"><div className="fill" style={{ width: `${(r.score / max) * 100}%`, background: letterColor(AVATARS.indexOf(r.avatar as never)) }} /></div>
          <div className="sc">{r.score}</div>
        </div>
      ))}
    </div>
  )
}

export function HostGame() {
  const { code = '' } = useParams()
  const token = store.hostToken(code)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data: v, error: pollErr, offline, setData } = usePoll<HostView>(() => api.hostState(code, token ?? ''), 1500, !!token)

  if (!token) return <main className="page"><Wordmark /><h1>Not your game</h1><p className="muted">This browser is not the host of {code.toUpperCase()}.</p></main>
  if (pollErr && !v) return <main className="page"><Wordmark /><ErrorBox message={pollErr.message} /></main>
  if (!v) return <main className="page"><Waking offline={offline} /><p className="muted">Loading&hellip;</p></main>

  const act = async (action: 'start' | 'next' | 'reveal' | 'end') => {
    setBusy(true)
    setError(null)
    try {
      setData(await api.hostAction(code, token, action, v.step))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Cannot reach the server')
    } finally {
      setBusy(false)
    }
  }

  const kick = (id: string) => api.kick(code, token, id).catch(() => undefined)

  return (
    <main className="host">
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
              <button className="btn" disabled={busy || v.players.length < 2} onClick={() => act('start')}>Start game</button>
            </div>
            {v.players.length < 2 && <p className="muted">Need at least 2 players.</p>}
          </div>
        </>
      )}

      {v.status === 'bluffing' && (
        <>
          <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 }}>
            <div className="eyebrow" style={{ fontSize: 24 }}>Make up a believable answer</div>
            <h1 className="host-title">{v.question?.text}</h1>
          </div>
          <div className="panel">
            <div className="panel-row"><strong style={{ fontSize: 22 }}>{v.bluffed_count} of {v.player_count} have bluffed</strong></div>
            <div className="panel-row">
              <div className="chips">
                {v.players.map((p) => (
                  <span className={`chip ${p.has_bluffed ? 'done' : ''}`} key={p.id}><Avatar name={p.nickname} color={p.avatar} />{p.nickname} &middot; {p.has_bluffed ? 'in' : 'thinking'}</span>
                ))}
              </div>
              <button className="btn small" disabled={busy} onClick={() => act('next')}>{v.turn_index + 1 < v.turn_count ? 'Next question' : 'Start guessing'}</button>
            </div>
          </div>
        </>
      )}

      {v.status === 'guessing' && (
        <>
          <h1 className="host-title" style={{ fontSize: 'clamp(32px,4vw,52px)' }}>{v.question?.text}</h1>
          <div className="answer-grid">
            {v.answers?.map((a, i) => (
              <div className="answer-card" key={a.id}><span className="letter" style={{ background: letterColor(i) }}>{String.fromCharCode(65 + i)}</span>{a.text}</div>
            ))}
          </div>
          <div className="row">
            <div className="progress"><div style={{ width: `${(v.guessed_count / Math.max(1, v.player_count)) * 100}%` }} /></div>
            <strong style={{ fontSize: 22 }}>{v.guessed_count} of {v.player_count} guessed</strong>
            <button className="btn small" disabled={busy} onClick={() => act('reveal')}>Reveal</button>
          </div>
        </>
      )}

      {v.status === 'reveal' && (
        <>
          <h1 className="host-title" style={{ fontSize: 'clamp(30px,3.6vw,44px)' }}>{v.question?.text}</h1>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flexGrow: 1 }}>
            {[...(v.answers ?? [])].sort((a, b) => Number(b.is_correct) - Number(a.is_correct)).map((a) => {
              const byName = (n: string) => v.players.find((p) => p.nickname === n)
              const pts = (a: NonNullable<HostView['answers']>[number]) => {
                const picked = a.picked_by ?? []
                if (a.is_correct) return picked.length ? `+${1000 * v.multiplier} each` : ''
                const owners = (a.owners ?? []).filter((o) => !picked.includes(o))
                if (!picked.length || !(a.owners ?? []).length) return ''
                if (!owners.length) return 'own pick: 0'
                return `${owners.join(', ')} +${Math.round((picked.length * 500 * v.multiplier) / (a.owners ?? []).length)}`
              }
              return (
                <div className={`reveal-row ${a.is_correct ? 'correct' : ''}`} key={a.id}>
                  <div className="txt">
                    {a.text}
                    {a.is_correct ? <span className="tag">THE REAL ANSWER</span> : a.owners?.length ? <span className="tag">bluff by {a.owners.join(', ')}</span> : null}
                  </div>
                  <div className="pickers" aria-label="picked by">
                    {a.picked_by?.map((n) => <Avatar key={n} name={n} color={byName(n)?.avatar ?? 'coral'} />)}
                    {!a.picked_by?.length && <span className="muted">nobody</span>}
                  </div>
                  {pts(a) && <span className="pts">{pts(a)}</span>}
                  {!!a.likes && <span className="pill">{a.likes} like{a.likes > 1 ? 's' : ''}</span>}
                </div>
              )
            })}
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="muted" style={{ fontSize: 20 }}>
              {v.players.filter((p) => v.turn_points?.[p.id]).map((p) => `${p.nickname} +${v.turn_points?.[p.id]}`).join(' · ') || 'No points this time'}
            </div>
            <button className="btn small" disabled={busy} onClick={() => act('next')}>{v.turn_index + 1 < v.turn_count ? 'Next question' : 'Scoreboard'}</button>
          </div>
        </>
      )}

      {(v.status === 'scoreboard' || v.status === 'finished') && (
        <>
          <h1 style={{ fontSize: 'clamp(48px,7vw,72px)' }}>{v.status === 'finished' ? 'Final scores' : `End of round ${v.round}`}</h1>
          <div style={{ flexGrow: 1 }}><Bars rows={v.scoreboard ?? []} /></div>
          {v.status === 'scoreboard' && (
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted" style={{ fontSize: 20 }}>{v.has_next_round ? `Round ${v.round + 1} multiplies every point by ${v.round + 1}.` : 'That was the last round.'}</span>
              <button className="btn small" disabled={busy} onClick={() => act('next')}>{v.has_next_round ? `Start round ${v.round + 1}` : 'Final scores'}</button>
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
