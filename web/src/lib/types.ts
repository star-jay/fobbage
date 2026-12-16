export type Status = 'lobby' | 'bluffing' | 'guessing' | 'reveal' | 'scoreboard' | 'finished'

export interface ScoreRow {
  player_id: string
  nickname: string
  avatar: string
  score: number
  likes: number
  rank: number
}

export interface AnswerRow {
  id: string
  /** Absent on phones while guessing: they show letters only. */
  text?: string
  position: number
  is_correct?: boolean
  owners?: string[]
  picked_by?: string[]
  likes?: number
}

interface ViewBase {
  code: string
  status: Status
  version: number
  step: number
  round: number
  rounds_total: number
  multiplier: number
  turn_index: number
  turn_count: number
  quiz_title: string
  join_url: string
  poll_ms: number
  has_next_round: boolean
  player_count: number
  question: { id: string; text: string; image_url: string | null } | null
  answers: AnswerRow[] | null
  scoreboard?: ScoreRow[]
}

export interface HostPlayer {
  id: string
  nickname: string
  avatar: string
  connected: boolean
  has_bluffed: boolean
  has_guessed: boolean
  score: number
  reclaim_count: number
}

export interface HostView extends ViewBase {
  players: HostPlayer[]
  bluffed_count: number
  guessed_count: number
  turn_points?: Record<string, number>
  correct_answer?: string | null
  /** Only at the reveal: the picture shown with the real answer. */
  reveal_image_url?: string | null
  /** TEMPORARY (Whale Xmas quiz): this question's gift, at its reveal. Absent or null otherwise. */
  gift?: { player_id: string; nickname: string; answer_id: string } | null
  /** TEMPORARY (Whale Xmas quiz): ids of players who got a gift so far. */
  gifted?: string[]
}

export interface MeView extends ViewBase {
  me: { id: string; nickname: string; avatar: string; score: number; rank: number | null }
  my_bluff: string | null
  my_guess: string | null
  my_likes: string[]
}

export interface QuizSummary {
  id: string
  title: string
  /** Listed on the host's "Pick a quiz" for everyone. Hidden quizzes show only under "My quizzes". */
  is_public: boolean
  question_count: number
  rounds: number[]
}

export interface QuizQuestion {
  id?: string
  round: number
  text: string
  correct_answer: string
  image_url?: string | null
  reveal_image_url?: string | null
}

export interface Quiz extends QuizSummary {
  questions: QuizQuestion[]
}

export interface Roster {
  code: string
  status: Status
  players: { id: string; nickname: string; avatar: string }[]
}
