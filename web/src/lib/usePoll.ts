import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, NetworkError } from './api'

export interface PollState<T> {
  data: T | null
  error: ApiError | null
  /** true while the server is unreachable (e.g. a free host waking up). */
  offline: boolean
  refresh: () => Promise<void>
  setData: (d: T) => void
}

/**
 * Calls `fetcher` on an interval. `fetcher` may return null (HTTP 304: nothing new).
 * Slows down while the tab is hidden. Stops on 4xx errors (they will not fix themselves).
 */
export function usePoll<T>(fetcher: (prev: T | null) => Promise<T | null>, intervalMs: number, enabled = true): PollState<T> {
  const [data, setDataState] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [offline, setOffline] = useState(false)
  const dataRef = useRef<T | null>(null)
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher
  const stopped = useRef(false)
  const offlineRef = useRef(false)

  const setData = useCallback((d: T) => {
    dataRef.current = d
    setDataState(d)
  }, [])

  const tick = useCallback(async () => {
    try {
      const next = await fetchRef.current(dataRef.current)
      offlineRef.current = false
      setOffline(false)
      setError(null)
      if (next) setData(next)
    } catch (e) {
      if (e instanceof NetworkError) {
        offlineRef.current = true
        setOffline(true)
      }
      else if (e instanceof ApiError) {
        setError(e)
        if (e.status >= 400 && e.status < 500 && e.status !== 409) stopped.current = true
      }
    }
  }, [setData])

  useEffect(() => {
    if (!enabled) return
    stopped.current = false
    let timer: number | undefined
    let alive = true
    const loop = async () => {
      if (!alive || stopped.current) return
      await tick()
      if (!alive || stopped.current) return
      const delay = document.hidden ? Math.max(intervalMs * 2.5, 5000) : offlineRef.current ? 4000 : intervalMs
      timer = window.setTimeout(loop, delay)
    }
    loop()
    const onVisible = () => {
      if (!document.hidden && !stopped.current) {
        window.clearTimeout(timer)
        loop()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs, tick])

  return { data, error, offline, refresh: tick, setData }
}
