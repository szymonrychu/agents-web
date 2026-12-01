import { lazy, Suspense, useMemo } from 'react'
import Box from '@mui/material/Box'
import { Navigate, Outlet, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router'
import { SessionExpiredBanner } from './api/SessionExpiredBanner'
import { useProject } from './projects/ProjectContext'
import { SessionRoute, SessionsIndex, findSession, type SessionsOutlet } from './sessions/SessionRoute'
import { sessionPath } from './sessions/paths'
import { SessionTabs, useSessionTabs } from './sessions/sessionTabs'
import { TopBar } from './layout/TopBar'
import { useShellDialogs } from './layout/useShellDialogs'
import { NotFound } from './layout/NotFound'
import { useSessions } from './ribbon/useSessions'
import { lastTalkedSuperleader, orderSessions } from './ribbon/orderSessions'
import { useMenuEntries } from './backends/registry'
import { keepProject } from './backends/paths'
import { SettingsRoute } from './backends/SettingsRoute'
import { TOKENS } from './theme'
import { TasksRoute } from './tasks/routes'
import { SpecsRoute } from './specs/routes'
import { ApprovalsRoute } from './approvals/routes'
import { safeArea } from './layout/safeArea'
import { useVisualViewport } from './layout/useVisualViewport'
import { useAttention } from './attention/useAttention'

// The graph libraries load only when the page is opened.
const MindmapsRoute = lazy(() => import('./mindmap/routes'))

export const APP_NAME = 'Agent Orchestrator';

/** The layout route: the top bar over every section, the section in the main area. */
function Shell() {
  const { state, all, sessions: alphabetical, dismiss, update } = useSessions(useProject().project)
  // The tab order is derived on every render (pins over the alphabetical list) and never stored.
  const lastTalkedId = useMemo(() => lastTalkedSuperleader(alphabetical), [alphabetical])
  const attention = useAttention(alphabetical)
  const sessions = useMemo(() => orderSessions(alphabetical, { lastTalkedId, attentionIds: attention.ids }), [alphabetical, lastTalkedId, attention.ids])
  const navigate = useNavigate()
  const location = useLocation()
  // The URL selects the session: `/sessions/<slug or id>`, whatever project is selected; other paths select no tab.
  const match = useMatch('/sessions/:ref/*')
  const current = findSession(all.sessions, match?.params.ref)
  const tabs = useSessionTabs(current && !current.discarded ? current : undefined, match?.params['*'])
  const entries = useMenuEntries()
  // A discarded entry is opened by id: its slug may since belong to a live session, which a slug path would show instead.
  const show = (id: string) => {
    const entry = all.sessions[id]
    navigate(sessionPath(entry && !entry.discarded ? entry.session.slug : id, location.search))
  }
  // Dismissing the open session leaves its path in place (replace): the path would name nothing.
  const onDismiss = (id: string) => {
    dismiss(id)
    if (current?.session.id === id) navigate(sessionPath(null, location.search), { replace: true })
  }
  const { handlers, dialogs } = useShellDialogs({
    sessions: all.sessions,
    attention,
    onSessionUpdated: update,
    schedulesPath: entries.find((e) => e.id === 'schedules')?.path,
  })
  const outlet: SessionsOutlet = { state: all, show, dismiss: onDismiss, tabs }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
      <TopBar
        {...handlers}
        sessions={sessions}
        selectedId={current?.session.id ?? null}
        onSelect={show}
        onDismiss={onDismiss}
        tabStrip={current && tabs ? <SessionTabs slug={current.session.slug} state={tabs} /> : undefined}
        attention={attention.bySession}
        settingsCategories={entries.map((e) => ({ id: e.id, label: e.label, onOpen: () => navigate(keepProject(e.path, location.search)) }))}
      />
      <Box component="main" aria-label={APP_NAME} sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0, minHeight: 0, overflow: 'auto', p: 2, ...safeArea(['left', 'right', 'bottom'], 16) }}>
        {state.error && (
          <Box role="alert" sx={{ fontSize: TOKENS.fontSizes.sm, color: 'error.main' }}>
            {state.error}
          </Box>
        )}
        <Outlet context={outlet} />
      </Box>
      {dialogs}
    </Box>
  )
}

/** `/` lands on the sessions list in place (no history entry), keeping the query (`?project=`). */
function RedirectToSessions() {
  const { search } = useLocation()
  return <Navigate replace to={{ pathname: sessionPath(null), search }} />
}

export default function App() {
  useVisualViewport()
  return (
    <>
      <SessionExpiredBanner />
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<RedirectToSessions />} />
          <Route path="sessions" element={<SessionsIndex />} />
          <Route path="sessions/:ref/*" element={<SessionRoute />} />
          <Route path="tasks/*" element={<TasksRoute />} />
          <Route path="specs/*" element={<SpecsRoute />} />
          <Route path="approvals/*" element={<ApprovalsRoute />} />
          <Route path="settings/:section/*" element={<SettingsRoute />} />
          <Route path="mindmaps/*" element={<Suspense fallback={null}><MindmapsRoute /></Suspense>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
