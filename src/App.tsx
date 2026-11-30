import { lazy, Suspense, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import { Navigate, Outlet, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router'
import { SessionExpiredBanner } from './api/SessionExpiredBanner'
import { useProject } from './projects/ProjectContext'
import { RestartSessionDialog } from './sessions/RestartSessionDialog'
import { DiscardSessionDialog } from './sessions/DiscardSessionDialog'
import { InitScriptsDialog } from './sessions/InitScriptsDialog'
import { PermissionModeDialog } from './sessions/PermissionModeDialog'
import { NewSessionDialog } from './sessions/NewSessionDialog'
import { SessionRoute, SessionsIndex, findSession, type SessionsOutlet } from './sessions/SessionRoute'
import { sessionPath } from './sessions/paths'
import type { SessionView } from './api/client'
import { TopBar } from './layout/TopBar'
import { NotFound } from './layout/NotFound'
import { useSessions } from './ribbon/useSessions'
import { lastTalkedSuperleader, orderSessions } from './ribbon/orderSessions'
import { menuEntries } from './backends/registry'
import { getConfig } from './config/backends'
import { TOKENS } from './theme'
import { ProposalReviewDialog } from './proposals/ProposalReviewDialog'
import type { ProposalView } from './proposals/api'
import { TasksRoute } from './tasks/routes'
import { SpecsRoute } from './specs/routes'
import { ApprovalsRoute } from './approvals/routes'
import { safeArea } from './layout/safeArea'
import { useVisualViewport } from './layout/useVisualViewport'
import { useAttention } from './attention/useAttention'
import { DecisionsPreviewDialog } from './attention/DecisionsPreviewDialog'

// The graph libraries load only when the page is opened.
const MindmapsRoute = lazy(() => import('./mindmap/routes'))

export const APP_NAME = 'Agent Orchestrator';

/** The layout route: the top bar over every section, the section (or an open settings page) in the main area. */
function Shell() {
  const { state, sessions: alphabetical, dismiss, update } = useSessions(useProject().project)
  // The tab order is derived on every render (pins over the alphabetical list) and never stored.
  const lastTalkedId = useMemo(() => lastTalkedSuperleader(alphabetical), [alphabetical])
  const attention = useAttention(alphabetical)
  const sessions = useMemo(() => orderSessions(alphabetical, { lastTalkedId, attentionIds: attention.ids }), [alphabetical, lastTalkedId, attention.ids])
  const navigate = useNavigate()
  const location = useLocation()
  // The URL selects the session: `/sessions/<slug or id>`; every other path has no selected tab.
  const current = findSession(state.sessions, useMatch('/sessions/:ref')?.params.ref)
  const [creating, setCreating] = useState(false)
  // A settings page opened from the menu (or `?view=<entry id>`) covers the section until the location changes.
  const [view, setView] = useState<{ id: string | null; at: string } | null>(null)
  const viewId = view?.at === location.key ? view.id : new URLSearchParams(location.search).get('view')
  const openView = (id: string | null) => setView({ id, at: location.key })
  const [discarding, setDiscarding] = useState<SessionView | null>(null)
  const [restarting, setRestarting] = useState<SessionView | null>(null)
  const [initScripts, setInitScripts] = useState<SessionView | null>(null)
  const [permissions, setPermissions] = useState<SessionView | null>(null)
  const [proposal, setProposal] = useState<ProposalView | null>(null)
  const [proposalsRefresh, setProposalsRefresh] = useState(0)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const previewed = previewId === null ? undefined : state.sessions[previewId]
  // an open review is never replaced: a declined auto-open stays unseen and opens on a later poll
  const openProposal = (p?: ProposalView) => {
    if (!p) return openView('proposals')
    if (proposal) return false
    setProposal(p)
  }
  const config = getConfig()
  const entries = useMemo(() => menuEntries(config), [config])
  const openEntry = entries.find((e) => e.id === viewId)
  const show = (id: string) => navigate(sessionPath(state.sessions[id]?.session.slug ?? id, location.search))
  // Dismissing the open session leaves its path in place (replace): the path would name nothing.
  const onDismiss = (id: string) => {
    dismiss(id)
    if (current?.session.id === id) navigate(sessionPath(null, location.search), { replace: true })
  }
  const outlet: SessionsOutlet = { state, show, dismiss: onDismiss }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
      <TopBar
        sessions={sessions}
        selectedId={current?.session.id ?? null}
        onSelect={show}
        onNew={() => setCreating(true)}
        onInitScripts={setInitScripts}
        onPermissions={setPermissions}
        onDiscard={setDiscarding}
        onRestart={setRestarting}
        onDismiss={onDismiss}
        onSessionUpdated={update}
        onOpenProposals={openProposal}
        proposalsRefreshKey={proposalsRefresh}
        attention={attention.bySession}
        onOpenDecisions={(s) => setPreviewId(s.id)}
        settingsCategories={entries.map((e) => ({ id: e.id, label: e.label, onOpen: () => openView(e.id) }))}
      />
      <Box component="main" aria-label={APP_NAME} sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', p: 2, ...safeArea(['left', 'right', 'bottom'], 16) }}>
        {state.error && (
          <Box role="alert" sx={{ fontSize: TOKENS.fontSizes.sm, color: 'error.main' }}>
            {state.error}
          </Box>
        )}
        {openEntry ? openEntry.render(() => openView(null), show) : <Outlet context={outlet} />}
      </Box>
      <NewSessionDialog open={creating} onClose={() => setCreating(false)} onCreated={(c) => { setCreating(false); navigate(sessionPath(c.slug, location.search)) }} />
      {proposal && <ProposalReviewDialog key={`${proposal.id}:${proposal.revision}`} proposal={proposal} onClose={() => setProposal(null)} onOpenSchedule={entries.some((e) => e.id === 'schedules') ? () => { setProposal(null); openView('schedules') } : undefined} onOpenSession={(id) => { setProposal(null); show(id) }} onChanged={() => setProposalsRefresh((n) => n + 1)} />}
      {previewed && !previewed.discarded && (
        <DecisionsPreviewDialog session={previewed.session} tasks={attention.bySession.get(previewed.session.id)?.tasks ?? []} onChanged={() => void attention.refresh()} onClose={() => setPreviewId(null)} />
      )}
      {initScripts && <InitScriptsDialog open session={initScripts} onClose={() => setInitScripts(null)} />}
      {permissions && <PermissionModeDialog open session={permissions} onClose={() => setPermissions(null)} />}
      {restarting && <RestartSessionDialog open session={restarting} onClose={() => setRestarting(null)} />}
      {discarding && <DiscardSessionDialog open session={discarding} onClose={() => setDiscarding(null)} onDiscarded={() => setDiscarding(null)} />}
    </Box>
  )
}

/** `/` lands on the sessions list in place (no history entry), keeping the query (`?project=`, `?view=`). */
function Home() {
  return <Navigate replace to={{ pathname: sessionPath(null), search: useLocation().search }} />
}

export default function App() {
  useVisualViewport()
  return (
    <>
      <SessionExpiredBanner />
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="sessions" element={<SessionsIndex />} />
          <Route path="sessions/:ref" element={<SessionRoute />} />
          <Route path="tasks/*" element={<TasksRoute />} />
          <Route path="specs/*" element={<SpecsRoute />} />
          <Route path="approvals/*" element={<ApprovalsRoute />} />
          <Route path="mindmaps/*" element={<Suspense fallback={null}><MindmapsRoute /></Suspense>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
