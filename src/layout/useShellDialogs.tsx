import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { keepProject, settingsPath } from '../backends/paths'
import { sessionPath } from '../sessions/paths'
import type { SessionView } from '../api/client'
import type { Attention } from '../attention/useAttention'
import { DecisionsPreviewDialog } from '../attention/DecisionsPreviewDialog'
import { ProposalReviewDialog } from '../proposals/ProposalReviewDialog'
import type { ProposalView } from '../proposals/api'
import { DiscardSessionDialog } from '../sessions/DiscardSessionDialog'
import { InitScriptsDialog } from '../sessions/InitScriptsDialog'
import { SessionLabelsDialog } from '../sessions/SessionLabelsDialog'
import { PermissionModeDialog } from '../sessions/PermissionModeDialog'
import { RestartSessionDialog } from '../sessions/RestartSessionDialog'
import type { SessionEntry } from '../ribbon/useSessions'

export interface ShellDialogsDeps {
  sessions: Record<string, SessionEntry>
  attention: Attention
  /** Applies a session returned by a REST call, to show it before the stream catches up. */
  onSessionUpdated: (session: SessionView) => void
  /** The Schedules page path, when the schedules backend is configured. */
  schedulesPath?: string
}

/** The session whose labels dialog is open; its id is dropped when the session goes missing or is discarded, so it cannot reopen later. */
function useLabelsDialog(sessions: Record<string, SessionEntry>) {
  const [id, setId] = useState<string | null>(null)
  const entry = id === null ? undefined : sessions[id]
  if (id !== null && (!entry || entry.discarded)) setId(null)
  return [entry, setId] as const
}

/** The shell's modal dialogs: their open state, the handlers the top bar calls, and the dialogs to render. */
export function useShellDialogs({ sessions, attention, onSessionUpdated, schedulesPath }: ShellDialogsDeps) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const [discarding, setDiscarding] = useState<SessionView | null>(null)
  const [restarting, setRestarting] = useState<SessionView | null>(null)
  const [initScripts, setInitScripts] = useState<SessionView | null>(null)
  const [permissions, setPermissions] = useState<SessionView | null>(null)
  const [labelled, setLabelsId] = useLabelsDialog(sessions)
  const [proposal, setProposal] = useState<ProposalView | null>(null)
  const [proposalsRefresh, setProposalsRefresh] = useState(0)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const previewed = previewId === null ? undefined : sessions[previewId]
  // an open review is never replaced: a declined auto-open stays unseen and opens on a later poll
  const openProposal = (p?: ProposalView) => {
    if (!p) return void navigate(keepProject(settingsPath('proposals'), search))
    if (proposal) return false
    setProposal(p)
  }
  const handlers = {
    onInitScripts: setInitScripts,
    onPermissions: setPermissions,
    onLabels: (s: SessionView) => setLabelsId(s.id),
    onDiscard: setDiscarding,
    onRestart: setRestarting,
    onOpenProposals: openProposal,
    onOpenDecisions: (s: SessionView) => setPreviewId(s.id),
    proposalsRefreshKey: proposalsRefresh,
  }
  const dialogs: ReactNode = (
    <>
      {proposal && (
        <ProposalReviewDialog
          key={`${proposal.id}:${proposal.revision}`}
          proposal={proposal}
          onClose={() => setProposal(null)}
          schedulesPath={schedulesPath && keepProject(schedulesPath, search)}
          toSession={(id) => sessionPath(sessions[id]?.session.slug ?? id, search)}
          onChanged={() => setProposalsRefresh((n) => n + 1)}
        />
      )}
      {previewed && !previewed.discarded && (
        <DecisionsPreviewDialog session={previewed.session} tasks={attention.bySession.get(previewed.session.id)?.tasks ?? []} onChanged={() => void attention.refresh()} onClose={() => setPreviewId(null)} />
      )}
      {initScripts && <InitScriptsDialog open session={initScripts} onClose={() => setInitScripts(null)} />}
      {permissions && <PermissionModeDialog open session={permissions} onClose={() => setPermissions(null)} />}
      {labelled && !labelled.discarded && <SessionLabelsDialog session={labelled.session} onUpdated={onSessionUpdated} onClose={() => setLabelsId(null)} />}
      {restarting && <RestartSessionDialog open session={restarting} onClose={() => setRestarting(null)} />}
      {discarding && <DiscardSessionDialog open session={discarding} onClose={() => setDiscarding(null)} onDiscarded={() => setDiscarding(null)} />}
    </>
  )
  return { handlers, dialogs }
}
