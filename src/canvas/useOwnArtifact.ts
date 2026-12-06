/** Whether the session itself created an artifact: the Canvas tab's presence. */
import { useEffect, useState } from 'react'
import { eventStreamUrl, type SessionView } from '../api/client'
import { openStream } from '../api/stream'
import { listArtifacts } from './api'

export interface OwnArtifactState {
  /** True when the project's artifact list has an item whose session_id is this session. */
  has: boolean
  /** True once the current session's first list settled (succeeded or failed), so `has` false really means none. */
  loaded: boolean
}

/** Lists the project's artifacts and follows the session's `artifact` events; data of a previous session is never returned for the next one. */
export function useOwnArtifact(session: Pick<SessionView, 'id' | 'project'> | undefined): OwnArtifactState {
  const id = session?.id
  const project = session?.project
  const [done, setDone] = useState<{ id: string; has: boolean }>()
  useEffect(() => {
    if (id === undefined || !project) return
    // Only the newest request of this effect (this session and project) may settle the state; cleanup stales the rest.
    let latest = 0
    let live = true
    const refresh = () => {
      const n = ++latest
      listArtifacts(project).then(
        (items) => {
          if (live && n === latest) setDone({ id, has: items.some((i) => i.session_id === id) })
        },
        // A failed list settles too (no own artifact known); the next event or reconnect retries.
        () => {
          if (live && n === latest) setDone((d) => (d?.id === id ? d : { id, has: false }))
        },
      )
    }
    refresh()
    const stream = openStream(eventStreamUrl(id), { eventNames: ['artifact'], onOpen: refresh, onEvent: refresh })
    return () => {
      live = false
      stream.close()
    }
  }, [id, project])
  // A session without a project has no artifact list: it is settled with no artifact, so a Canvas path can leave.
  if (id !== undefined && !project) return { has: false, loaded: true }
  const current = done !== undefined && done.id === id
  return { has: current && done.has, loaded: current }
}
