import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, NetworkError } from './api'

export interface PollState<T> {
  data: T | null
  error: ApiError | null
  /** true while the server is unreachable (e.g. a free host waking up). */
  offline: boolean
  /** Poll now. Safe to call any time: it never starts a second loop. */
  refresh: () => void
  /** Apply data from elsewhere (e.g. a host action's response). Ignored if older than what is shown. */
  setData: (d: T) => void
}

type Versioned = { version: number }

/**
 * Calls `fetcher` on an interval. `fetcher` may return null (HTTP 304: nothing new).
 * Slows down while the tab is hidden. Stops on 4xx errors (they will not fix themselves).
 *
 * Only one request is in flight at a time, and a response older than the data on screen
 * (lower `version`) is dropped, so a slow poll can never put the screen back a step.
 */
export function usePoll<T extends Versioned>(
  fetcher: (prev: T | null) => Promise<T | null>,
  /** Fixed, or worked out from the latest data (phones use the server's `poll_ms`). Read on every tick. */
  intervalMs: number | ((data: T | null) => number),
  enabled = true,
): PollState<T> {
  const [data, setDataState] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [offline, setOffline] = useState(false)
  const dataRef = useRef<T | null>(null)
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher
  const intervalRef = useRef(intervalMs)
  intervalRef.current = intervalMs
  const kickRef = useRef<() => void>(() => undefined)

  const setData = useCallback((d: T) => {
    const cur = dataRef.current
    if (cur && d.version < cur.version) return
    dataRef.current = d
    setDataState(d)
  }, [])

  useEffect(() => {
    if (!enabled) return
    let alive = true
    let stopped = false
    let inFlight = false
    let again = false
    let isOffline = false
    let timer: number | undefined

    const schedule = () => {
      window.clearTimeout(timer)
      if (!alive || stopped) return
      const i = intervalRef.current
      const ms = typeof i === 'function' ? i(dataRef.current) : i
      const delay = document.hidden ? Math.max(ms * 2.5, 5000) : isOffline ? 4000 : ms
      timer = window.setTimeout(run, delay)
    }

    async function run() {
      if (!alive || stopped) return
      if (inFlight) {
        again = true
        return
      }
      window.clearTimeout(timer)
      inFlight = true
      try {
        const next = await fetchRef.current(dataRef.current)
        if (!alive) return
        isOffline = false
        setOffline(false)
        setError(null)
        if (next) setData(next)
      } catch (e) {
        if (!alive) return
        if (e instanceof NetworkError) {
          isOffline = true
          setOffline(true)
        } else if (e instanceof ApiError) {
          setError(e)
          if (e.status >= 400 && e.status < 500 && e.status !== 409) stopped = true
        }
      } finally {
        inFlight = false
      }
      if (again) {
        again = false
        run()
      } else {
        schedule()
      }
    }

    kickRef.current = run
    run()
    const onVisible = () => {
      if (!document.hidden) run()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearTimeout(timer)
      kickRef.current = () => undefined
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, setData])

  const refresh = useCallback(() => kickRef.current(), [])
  return { data, error, offline, refresh, setData }
}
