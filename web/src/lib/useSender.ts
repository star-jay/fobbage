import { useCallback, useEffect, useReducer, useRef } from 'react'
import { ApiError, NetworkError } from './api'

const RETRY_EVERY_MS = 2000
const GIVE_UP_AFTER_MS = 20000

type Entry = { value: unknown; inFlight: boolean }

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
/** Network trouble or a host waking up (502/503/504): worth trying again. */
const retryable = (e: unknown) => e instanceof NetworkError || (e instanceof ApiError && e.status >= 500)

/**
 * Optimistic player actions. `send(key, value, fn)` shows `value` at once (read it back with
 * `get(key, serverValue)`) and runs `fn(value)` in the background.
 *
 * - Per key, only the last tap counts: requests run one after another, and taps made while
 *   one is in flight collapse into a single follow-up with the latest value.
 * - Network trouble: retried quietly every 2 s for up to 20 s, then undone with a message.
 * - The server says no (e.g. the host moved on): undone at once with the server's message.
 * - `scope` changes (a new question or phase) drop everything still shown or in flight.
 */
export function useSender(scope: string, onDone: () => void, onFail: (message: string) => void) {
  const entries = useRef(new Map<string, Entry>())
  const gen = useRef(0)
  const [, rerender] = useReducer((x: number) => x + 1, 0)
  const cb = useRef({ onDone, onFail })
  cb.current = { onDone, onFail }

  useEffect(() => {
    gen.current += 1
    entries.current.clear()
    rerender()
  }, [scope])

  const get = useCallback(<T,>(key: string, server: T): T => {
    const e = entries.current.get(key)
    return e ? (e.value as T) : server
  }, [])

  const send = useCallback(<V,>(key: string, value: V, fn: (v: V) => Promise<unknown>) => {
    const myGen = gen.current
    const existing = entries.current.get(key)
    if (existing?.inFlight) {
      existing.value = value // the running loop sends it next
      rerender()
      return
    }
    const entry: Entry = { value, inFlight: true }
    entries.current.set(key, entry)
    rerender()

    const loop = async () => {
      for (;;) {
        let target = entry.value as V
        const deadline = Date.now() + GIVE_UP_AFTER_MS
        let failure: string | null = null
        for (;;) {
          target = entry.value as V // a retry sends the latest tap
          try {
            await fn(target)
            break
          } catch (e) {
            if (gen.current !== myGen) return
            if (retryable(e) && Date.now() < deadline) {
              await sleep(RETRY_EVERY_MS)
              if (gen.current !== myGen) return
              continue
            }
            failure = e instanceof ApiError && !retryable(e) ? e.message : "Didn't get through, tap again"
            break
          }
        }
        if (gen.current !== myGen) return
        if (failure) {
          entries.current.delete(key)
          rerender()
          cb.current.onFail(failure)
          return
        }
        if (entry.value === target) break
        // a newer tap arrived while this one was on its way: send that one too
      }
      entry.inFlight = false
      // Keep showing the value: it is what the server now holds. Fetch the rest of the state.
      cb.current.onDone()
    }
    void loop()
  }, [])

  return { get, send }
}
