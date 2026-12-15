// Identity lives in the browser: a secret token per game. No accounts.
// localStorage can throw (private mode); every access is guarded.

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore */
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

export interface StoredPlayer {
  id: string
  token: string
  nickname: string
  avatar: string
}

const norm = (code: string) => code.toUpperCase()

export const store = {
  player: (code: string) => read<StoredPlayer>(`fobbage:player:${norm(code)}`),
  setPlayer: (code: string, p: StoredPlayer) => write(`fobbage:player:${norm(code)}`, p),
  clearPlayer: (code: string) => remove(`fobbage:player:${norm(code)}`),

  hostToken: (code: string) => read<string>(`fobbage:host:${norm(code)}`),
  setHostToken: (code: string, token: string) => write(`fobbage:host:${norm(code)}`, token),

  editToken: (quizId: string) => read<string>(`fobbage:quiz:${quizId}`),
  setEditToken: (quizId: string, token: string) => write(`fobbage:quiz:${quizId}`, token),
  clearEditToken: (quizId: string) => remove(`fobbage:quiz:${quizId}`),
  /** Ids of the quizzes this browser can edit: made here, or opened from an edit link. */
  myQuizIds: (): string[] => {
    try {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith('fobbage:quiz:'))
        .map((k) => k.slice('fobbage:quiz:'.length))
    } catch {
      return []
    }
  },

  lastNickname: () => read<string>('fobbage:nickname'),
  setLastNickname: (n: string) => write('fobbage:nickname', n),
}
