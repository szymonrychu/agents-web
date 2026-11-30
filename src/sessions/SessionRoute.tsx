import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useOutletContext, useParams } from 'react-router'
import { ChatView } from '../chat/ChatView'
import { isConfigured } from '../config/backends'
import { NotFound } from '../layout/NotFound'
import { Workspace } from '../layout/Workspace'
import { SpecProgressPanel } from '../progress/SpecProgressPanel'
import { sortedAgents, type SessionEntry, type SessionsState } from '../ribbon/useSessions'
import { SessionsPage } from './SessionsPage'

/** What the layout route hands the session routes through its Outlet. */
export interface SessionsOutlet {
  /** Every session, unfiltered by project: a path names a session whatever project is selected. */
  state: SessionsState
  /** Navigates (push) to the session's page. */
  show: (id: string) => void
  dismiss: (id: string) => void
}

/** The session a `/sessions/<ref>` names: by id, else by slug, a live one before a discarded one of the same slug. */
export function findSession(sessions: Record<string, SessionEntry>, ref: string | undefined): SessionEntry | undefined {
  if (ref === undefined) return undefined
  const bySlug = Object.values(sessions).filter((e) => e.session.slug === ref)
  return sessions[ref] ?? bySlug.find((e) => !e.discarded) ?? bySlug[0]
}

/** `/sessions`: the sessions list. */
export function SessionsIndex() {
  return <SessionsPage onOpen={useOutletContext<SessionsOutlet>().show} />
}

/** `/sessions/<slug or id>`: that session's workspace; not found once the sessions loaded without error and none matches (the shell shows a load error). */
export function SessionRoute() {
  const { ref } = useParams()
  const { state, dismiss } = useOutletContext<SessionsOutlet>()
  const entry = findSession(state.sessions, ref)
  if (!entry) return state.loaded && !state.error ? <NotFound /> : null
  if (entry.discarded) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Typography color="text.secondary">{`Session ${entry.session.slug} was discarded`}</Typography>
        <Button size="small" onClick={() => dismiss(entry.session.id)}>Dismiss</Button>
      </Box>
    )
  }
  return (
    <Box sx={{ flexGrow: 1, minHeight: 0 }}>
      <Workspace
        sessionId={entry.session.id}
        progress={isConfigured('taskboard') ? <SpecProgressPanel sessionId={entry.session.id} /> : undefined}
        chat={<ChatView session={entry.session} agents={sortedAgents(entry)} />}
      />
    </Box>
  )
}
