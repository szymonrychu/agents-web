/** The session's spec progress, polled once for everything that shows it (the Progress tab's presence and its panel). */
import { useState } from 'react'
import { isConfigured } from '../config/backends'
import { useSpecStream } from '../specs/useSpecStream'
import { useTaskStream } from '../tasks/useTaskStream'
import { usePoll } from '../triggers/usePoll'
import { loadSpecProgress, type SpecProgress } from './specProgress'

/** Progress poll cadence; the task and spec streams refresh in between. */
const POLL_MS = 10_000

export interface SpecProgressState {
  /** The spec of the session's in_progress task with its tasks and steps; null without one, without the taskboard backend or before the first load. */
  progress: SpecProgress | null
  /** True once the current session's first load settled (succeeded or failed), so a null `progress` really means none. */
  loaded: boolean
  error: Error | undefined
}

/**
 * Polls (10 s, plus the task and spec streams) the spec progress of `sessionId`. Without a session or the taskboard backend nothing is
 * fetched and `progress` stays null. Data of a previous session is never returned for the next one.
 */
export function useSpecProgress(sessionId: string | undefined): SpecProgressState {
  const enabled = sessionId !== undefined && isConfigured('taskboard')
  const { data, error, refresh } = usePoll(async () => ({ sessionId, progress: enabled ? await loadSpecProgress(sessionId) : null }), POLL_MS, [sessionId, enabled])
  // usePoll keeps `error` across dep changes, so remember which session it belongs to.
  const [errorOf, setErrorOf] = useState<{ error: Error; sessionId: string | undefined }>()
  if (error !== undefined && errorOf?.error !== error) setErrorOf({ error, sessionId })
  else if (error === undefined && errorOf !== undefined) setErrorOf(undefined)
  const ownError = error !== undefined && errorOf?.error === error && errorOf.sessionId === sessionId ? error : undefined
  useTaskStream(() => void refresh())
  useSpecStream(() => void refresh())
  const current = data !== undefined && data.sessionId === sessionId
  // A failed first load settles too (with no progress); a later successful poll brings progress back.
  const loaded = current || ownError !== undefined
  return { progress: current ? data.progress : null, loaded, error: loaded ? ownError : undefined }
}
