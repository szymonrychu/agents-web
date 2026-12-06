import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import { useOutletContext, useParams } from 'react-router'
import { NotFound } from '../layout/NotFound'
import type { SessionEntry, SessionsState } from '../ribbon/useSessions'
import { SessionsPage } from './SessionsPage'
import { sessionTabId, sessionTabPanelId, type SessionTabsState } from './sessionTabs'

/** What the layout route hands the session routes through its Outlet. */
export interface SessionsOutlet {
  /** Every session, unfiltered by project: a path names a session whatever project is selected. */
  state: SessionsState
  /** Navigates (push) to the session's page. */
  show: (id: string) => void
  dismiss: (id: string) => void
  /** The open live session's tabs; undefined when none is open. */
  tabs: SessionTabsState | undefined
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
  const { state, dismiss, tabs } = useOutletContext<SessionsOutlet>()
  const entry = findSession(state.sessions, ref)
  // Lazy tabs mount on first selection and stay mounted; keyed by session so another session starts unmounted.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const selectedKey = entry && tabs ? `${entry.session.id}:${tabs.selected}` : undefined
  if (selectedKey && !opened.has(selectedKey)) setOpened(new Set(opened).add(selectedKey))
  if (!entry) return state.loaded && !state.error ? <NotFound /> : null
  if (entry.discarded) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Typography color="text.secondary">{`Session ${entry.session.slug} was discarded`}</Typography>
        <Button size="small" onClick={() => dismiss(entry.session.id)}>Dismiss</Button>
      </Box>
    )
  }
  if (!tabs) return null
  const ctx = { entry, progress: tabs.progress, artifact: tabs.artifact }
  return (
    <Box data-testid="workspace" data-session={entry.session.id} sx={{ flexGrow: 1, minHeight: 0 }}>
      {/* Every present tab stays mounted (the composer draft survives a switch); only the selected one is shown. */}
      {tabs.tabs.map((t) => (
        <Box key={t.id} role="tabpanel" id={sessionTabPanelId(t.id)} aria-labelledby={sessionTabId(t.id)} hidden={t.id !== tabs.selected} sx={{ height: '100%', minHeight: 0, overflow: 'auto', display: t.id === tabs.selected ? 'block' : 'none' }}>
          {(!t.lazy || opened.has(`${entry.session.id}:${t.id}`) || t.id === tabs.selected) && t.render(ctx)}
        </Box>
      ))}
    </Box>
  )
}
