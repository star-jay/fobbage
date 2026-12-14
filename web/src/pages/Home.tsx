import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import type { QuizSummary } from '../lib/types'
import { store } from '../lib/storage'
import { ErrorBox, Waking, Wordmark } from '../components/bits'

export function Home() {
  const nav = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const go = async (e: React.FormEvent) => {
    e.preventDefault()
    const c = code.trim().toUpperCase()
    try {
      await api.roster(c)
      nav(`/j/${c}`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
    }
  }

  return (
    <main className="page">
      <Wordmark />
      <h1>Make up answers. Spot the real one.</h1>
      <form className="field" onSubmit={go}>
        <label htmlFor="code">Got a game code?</label>
        <input id="code" className="input code-input" maxLength={4} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD" autoComplete="off" />
        <ErrorBox message={error} />
        <button className="btn block" disabled={code.trim().length < 4}>Join game</button>
      </form>
      <div className="row">
        <Link className="btn ghost" to="/host">Host a game</Link>
        <Link className="btn ghost" to="/make">Make a quiz</Link>
      </div>
    </main>
  )
}

export function HostPick() {
  const nav = useNavigate()
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null)
  const [offline, setOffline] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      api.quizzes().then(
        (q) => alive && (setQuizzes(q), setOffline(false)),
        () => alive && (setOffline(true), setTimeout(load, 4000)),
      )
    load()
    return () => {
      alive = false
    }
  }, [])

  const host = async (id: string) => {
    try {
      const g = await api.createGame(id)
      store.setHostToken(g.code, g.host_token)
      nav(`/host/${g.code}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Cannot reach the server')
    }
  }

  return (
    <main className="page">
      <Wordmark />
      <h1>Pick a quiz</h1>
      <Waking offline={offline} />
      <ErrorBox message={error} />
      <div className="cards">
        {quizzes?.map((q) => (
          <div className="card" key={q.id}>
            <h3>{q.title}</h3>
            <p className="muted">{q.question_count} questions &middot; {q.rounds.length} rounds</p>
            <div className="row">
              <button className="btn small" onClick={() => host(q.id)}>Host</button>
              {store.editToken(q.id) && <Link className="btn small ghost" to={`/make/${q.id}`}>Edit</Link>}
            </div>
          </div>
        ))}
      </div>
    </main>
  )
}
