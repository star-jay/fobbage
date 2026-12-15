import type { HostView, MeView, Quiz, QuizQuestion, QuizSummary, Roster, ScoreRow } from './types'

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '') + '/api/v1'

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Raised when the server is unreachable (free hosts sleep and take up to a minute to wake). */
export class NetworkError extends Error {}

async function request<T>(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<T | null> {
  const headers: Record<string, string> = {}
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
  } catch {
    throw new NetworkError('Cannot reach the server')
  }
  if (res.status === 304 || res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = data?.error
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? `Request failed (${res.status})`)
  }
  return data as T
}

const must = <T,>(v: T | null): T => v as T

export const api = {
  quizzes: () => request<QuizSummary[]>('GET', '/quizzes').then(must),
  quiz: (id: string) => request<Quiz>('GET', `/quizzes/${id}`).then(must),
  createQuiz: (title: string, questions: QuizQuestion[], is_public: boolean) =>
    request<{ quiz: Quiz; edit_token: string }>('POST', '/quizzes', { body: { title, questions, is_public } }).then(must),
  updateQuiz: (id: string, token: string, title: string, questions: QuizQuestion[], is_public: boolean) =>
    request<Quiz>('PUT', `/quizzes/${id}`, { token, body: { title, questions, is_public } }).then(must),
  deleteQuiz: (id: string, token: string) => request<null>('DELETE', `/quizzes/${id}`, { token }),

  createGame: (quiz_id: string) =>
    request<{ code: string; host_token: string; join_url: string }>('POST', '/games', { body: { quiz_id } }).then(must),
  hostState: (code: string, token: string, since?: number) =>
    request<HostView>('GET', `/games/${code}/host${since ? `?since=${since}` : ''}`, { token }),
  hostAction: (code: string, token: string, action: 'start' | 'next' | 'reveal' | 'end', expected_step: number) =>
    request<HostView>('POST', `/games/${code}/${action}`, { token, body: { expected_step } }).then(must),
  kick: (code: string, token: string, playerId: string) => request<null>('DELETE', `/games/${code}/players/${playerId}`, { token }),

  roster: (code: string) => request<Roster>('GET', `/games/${code}/roster`).then(must),
  join: (code: string, nickname: string, avatar: string) =>
    request<{ player: { id: string; nickname: string; avatar: string }; player_token: string }>(
      'POST',
      `/games/${code}/players`,
      { body: { nickname, avatar } },
    ).then(must),
  reclaim: (code: string, playerId: string) =>
    request<{ player: { id: string; nickname: string; avatar: string }; player_token: string }>(
      'POST',
      `/games/${code}/players/${playerId}/reclaim`,
    ).then(must),
  me: (code: string, token: string, since?: number) =>
    request<MeView>('GET', `/games/${code}/me${since ? `?since=${since}` : ''}`, { token }),
  bluff: (code: string, token: string, text: string) => request<{ text: string }>('PUT', `/games/${code}/bluff`, { token, body: { text } }),
  guess: (code: string, token: string, answer_id: string) => request('PUT', `/games/${code}/guess`, { token, body: { answer_id } }),
  like: (code: string, token: string, answerId: string, on: boolean) =>
    request(on ? 'PUT' : 'DELETE', `/games/${code}/likes/${answerId}`, { token }),
  scoreboard: (code: string) => request<{ scoreboard: ScoreRow[] }>('GET', `/games/${code}/scoreboard`).then(must),
}
