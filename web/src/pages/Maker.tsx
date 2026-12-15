import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api'
import { store } from '../lib/storage'
import type { QuizQuestion } from '../lib/types'
import { ErrorBox, Wordmark } from '../components/bits'

const blank = (round = 1): QuizQuestion => ({ round, text: '', correct_answer: '' })
/** Pictures are links; the site is https, so only https links load. */
const badLink = (u?: string | null) => !!u?.trim() && !u.trim().startsWith('https://')

function PicField({ id, label, value, onChange }: { id: string; label: string; value?: string | null; onChange: (v: string) => void }) {
  const url = value?.trim() ?? ''
  return (
    <div className="pic-field">
      <div className="row">
        <input id={id} className="input" type="url" aria-label={label} placeholder={`${label} (https://…, optional)`} value={value ?? ''} maxLength={500} onChange={(e) => onChange(e.target.value)} />
        {url.startsWith('https://') && <img className="thumb" src={url} alt="" />}
      </div>
      {badLink(value) && <span className="muted" style={{ fontSize: 15 }}>The link must start with https://</span>}
    </div>
  )
}

export function Maker() {
  const { id } = useParams()
  const nav = useNavigate()
  const [title, setTitle] = useState('')
  const [qs, setQs] = useState<QuizQuestion[]>([blank(), blank(), blank()])
  const [error, setError] = useState<string | null>(null)
  const token = id ? store.editToken(id) : null

  useEffect(() => {
    if (id) api.quiz(id).then((q) => (setTitle(q.title), setQs(q.questions)), (e) => setError(e.message))
  }, [id])

  const set = (i: number, patch: Partial<QuizQuestion>) => setQs((a) => a.map((q, j) => (j === i ? { ...q, ...patch } : q)))
  const valid =
    title.trim() && qs.some((q) => q.text.trim() && q.correct_answer.trim()) && !qs.some((q) => badLink(q.image_url) || badLink(q.reveal_image_url))

  const save = async () => {
    const clean = qs.filter((q) => q.text.trim() && q.correct_answer.trim())
    setError(null)
    try {
      if (id && token) await api.updateQuiz(id, token, title, clean)
      else {
        const r = await api.createQuiz(title, clean)
        store.setEditToken(r.quiz.id, r.edit_token)
      }
      nav('/host')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Cannot reach the server')
    }
  }

  if (id && !token) return <main className="page"><Wordmark /><h1>Not your quiz</h1><p className="muted">Only the browser that made a quiz can edit it.</p></main>

  return (
    <main className="page">
      <Wordmark />
      <h1>{id ? 'Edit quiz' : 'Make a quiz'}</h1>
      <div className="field"><label htmlFor="t">Title</label><input id="t" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></div>
      {qs.map((q, i) => (
        <div className="q-edit" key={i}>
          <div className="row">
            <label className="muted" htmlFor={`r${i}`}>Round</label>
            <input id={`r${i}`} className="input" style={{ width: 80 }} type="number" min={1} max={10} value={q.round} onChange={(e) => set(i, { round: Math.max(1, Number(e.target.value) || 1) })} />
            <button className="btn small ghost" onClick={() => setQs((a) => a.filter((_, j) => j !== i))}>Remove</button>
          </div>
          <input className="input" aria-label={`Question ${i + 1}`} placeholder="Question" value={q.text} maxLength={300} onChange={(e) => set(i, { text: e.target.value })} />
          <input className="input" aria-label={`Real answer ${i + 1}`} placeholder="Real answer" value={q.correct_answer} maxLength={400} onChange={(e) => set(i, { correct_answer: e.target.value })} />
          <PicField id={`qi${i}`} label="Question picture link" value={q.image_url} onChange={(image_url) => set(i, { image_url })} />
          <PicField id={`ri${i}`} label="Reveal picture link" value={q.reveal_image_url} onChange={(reveal_image_url) => set(i, { reveal_image_url })} />
        </div>
      ))}
      <ErrorBox message={error} />
      <div className="row">
        <button className="btn ghost" onClick={() => setQs((a) => [...a, blank(a.at(-1)?.round ?? 1)])}>Add question</button>
        <button className="btn" disabled={!valid} onClick={save}>Save quiz</button>
      </div>
    </main>
  )
}
