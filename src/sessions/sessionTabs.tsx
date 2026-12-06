/** The tabs of one session (Chat, Progress, Canvas): a typed registry, the URL-selected state and the strip shown in the top bar. */
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import { type ReactNode, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CanvasPanel } from '../canvas/CanvasPanel'
import { type OwnArtifactState, useOwnArtifact } from '../canvas/useOwnArtifact'
import { ChatView } from '../chat/ChatView'
import { SpecProgressPanel } from '../progress/SpecProgressPanel'
import { type SpecProgressState, useSpecProgress } from '../progress/useSpecProgress'
import { sortedAgents, type SessionEntry } from '../ribbon/useSessions'
import { sessionPath } from './paths'

/** What a tab decides and renders from. */
export interface SessionTabContext {
  entry: SessionEntry
  progress: SpecProgressState
  artifact: OwnArtifactState
}

export interface SessionTabDef {
  /** Also the URL segment after `/sessions/<ref>/`, except the first tab, which is the bare session path. */
  id: string
  label: string
  /** Absent means always present. */
  present?: (ctx: SessionTabContext) => boolean
  /** Mounted only once the tab has been selected (then kept mounted); for tabs that load something heavy, like an iframe. */
  lazy?: boolean
  render: (ctx: SessionTabContext) => ReactNode
}

/** Adding a tab is one entry here. The first entry is the default: unknown or absent tabs show it. */
export const SESSION_TABS: readonly SessionTabDef[] = [
  { id: 'chat', label: 'Chat', render: ({ entry }) => <ChatView session={entry.session} agents={sortedAgents(entry)} /> },
  { id: 'progress', label: 'Progress', present: ({ progress }) => progress.progress !== null, render: ({ progress }) => <SpecProgressPanel state={progress} /> },
  { id: 'canvas', label: 'Canvas', present: ({ artifact }) => artifact.has, lazy: true, render: ({ entry }) => <CanvasPanel session={entry.session} /> },
]

export interface SessionTabsState {
  /** The present tabs in registry order. */
  tabs: SessionTabDef[]
  selected: string
  progress: SpecProgressState
  artifact: OwnArtifactState
}

/**
 * The tabs of the open session and the selected one, from the URL segment after the session (`progress` in `/sessions/<ref>/progress`).
 * A tab that is not present shows Chat, and leaves its URL for the bare session path once its presence is settled.
 * @param entry - the open (live) session, or undefined when none is open.
 * @param segment - the URL segment naming the tab, if any.
 */
export function useSessionTabs(entry: SessionEntry | undefined, segment: string | undefined): SessionTabsState | undefined {
  const progress = useSpecProgress(entry?.session.id)
  const artifact = useOwnArtifact(entry?.session)
  const navigate = useNavigate()
  const { search } = useLocation()
  const ctx = entry ? { entry, progress, artifact } : undefined
  const tabs = ctx ? SESSION_TABS.filter((t) => t.present?.(ctx) ?? true) : []
  const requested = SESSION_TABS.slice(1).find((t) => t.id === segment)
  const selected = tabs.find((t) => t === requested)?.id ?? SESSION_TABS[0].id
  const slug = entry?.session.slug
  const gone = requested !== undefined && requested.id !== selected && progress.loaded && artifact.loaded
  useEffect(() => {
    if (gone && slug) navigate(sessionPath(slug, search), { replace: true })
  }, [gone, slug, search, navigate])
  return entry ? { tabs, selected, progress, artifact } : undefined
}

/** The DOM ids that link a tab to its panel (aria-controls / aria-labelledby). */
export const sessionTabId = (id: string) => `session-tab-${id}`
export const sessionTabPanelId = (id: string) => `session-tabpanel-${id}`

/** The strip of tabs of the open session; selecting a tab (click or arrow keys) pushes its path. */
export function SessionTabs({ slug, state }: { slug: string; state: SessionTabsState }) {
  const navigate = useNavigate()
  const { search } = useLocation()
  return (
    <Tabs
      value={state.selected}
      onChange={(_e, id: string) => navigate(sessionPath(slug, search, id === SESSION_TABS[0].id ? undefined : id))}
      selectionFollowsFocus
      variant="scrollable"
      scrollButtons="auto"
      aria-label="Session views"
      sx={{ minWidth: 0 }}
    >
      {state.tabs.map((t) => (
        <Tab key={t.id} value={t.id} label={t.label} id={sessionTabId(t.id)} aria-controls={sessionTabPanelId(t.id)} />
      ))}
    </Tabs>
  )
}
