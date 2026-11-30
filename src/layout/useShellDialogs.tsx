import { useState, type ReactNode } from 'react'
import type { SessionView } from '../api/client'
import type { Attention } from '../attention/useAttention'
import { DecisionsPreviewDialog } from '../attention/DecisionsPreviewDialog'
import { ProposalReviewDialog } from '../proposals/ProposalReviewDialog'
import type { ProposalView } from '../proposals/api'
import { DiscardSessionDialog } from '../sessions/DiscardSessionDialog'
import { InitScriptsDialog } from '../sessions/InitScriptsDialog'
import { NewSessionDialog } from '../sessions/NewSessionDialog'
import { PermissionModeDialog } from '../sessions/PermissionModeDialog'
import { RestartSessionDialog } from '../sessions/RestartSessionDialog'
import type { SessionEntry } from '../ribbon/useSessions'

export interface ShellDialogsDeps {
  sessions: Record<string, SessionEntry>
  attention: Attention
  /** Opens a session's page. */
  show: (id: string) => void
  /** A created session is in state and shown. */
  onCreated: (session: SessionView) => void
  /** Opens a settings section by its menu entry id (null closes the open one). */
  openView: (id: string | null) => void
  /** Whether a settings section with this entry id exists. */
  hasEntry: (id: string) => boolean
}

/** The shell's modal dialogs: their open state, the handlers the top bar calls, and the dialogs to render. */
export function useShellDialogs({ sessions, attention, show, onCreated, openView, hasEntry }: ShellDialogsDeps) {
  const [creating, setCreating] = useState(false)
  const [discarding, setDiscarding] = useState<SessionView | null>(null)
  const [restarting, setRestarting] = useState<SessionView | null>(null)
  const [initScripts, setInitScripts] = useState<SessionView | null>(null)
  const [permissions, setPermissions] = useState<SessionView | null>(null)
  const [proposal, setProposal] = useState<ProposalView | null>(null)
  const [proposalsRefresh, setProposalsRefresh] = useState(0)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const previewed = previewId === null ? undefined : sessions[previewId]
  // an open review is never replaced: a declined auto-open stays unseen and opens on a later poll
  const openProposal = (p?: ProposalView) => {
    if (!p) return openView('proposals')
    if (proposal) return false
    setProposal(p)
  }
  const handlers = {
    onNew: () => setCreating(true),
    onInitScripts: setInitScripts,
    onPermissions: setPermissions,
    onDiscard: setDiscarding,
    onRestart: setRestarting,
    onOpenProposals: openProposal,
    onOpenDecisions: (s: SessionView) => setPreviewId(s.id),
    proposalsRefreshKey: proposalsRefresh,
  }
  const openSchedule = hasEntry('schedules') ? () => { setProposal(null); openView('schedules') } : undefined
  const dialogs: ReactNode = (
    <>
      <NewSessionDialog open={creating} onClose={() => setCreating(false)} onCreated={(c) => { setCreating(false); onCreated(c) }} />
      {proposal && (
        <ProposalReviewDialog
          key={`${proposal.id}:${proposal.revision}`}
          proposal={proposal}
          onClose={() => setProposal(null)}
          onOpenSchedule={openSchedule}
          onOpenSession={(id) => { setProposal(null); show(id) }}
          onChanged={() => setProposalsRefresh((n) => n + 1)}
        />
      )}
      {previewed && !previewed.discarded && (
        <DecisionsPreviewDialog session={previewed.session} tasks={attention.bySession.get(previewed.session.id)?.tasks ?? []} onChanged={() => void attention.refresh()} onClose={() => setPreviewId(null)} />
      )}
      {initScripts && <InitScriptsDialog open session={initScripts} onClose={() => setInitScripts(null)} />}
      {permissions && <PermissionModeDialog open session={permissions} onClose={() => setPermissions(null)} />}
      {restarting && <RestartSessionDialog open session={restarting} onClose={() => setRestarting(null)} />}
      {discarding && <DiscardSessionDialog open session={discarding} onClose={() => setDiscarding(null)} onDiscarded={() => setDiscarding(null)} />}
    </>
  )
  return { handlers, dialogs }
}
