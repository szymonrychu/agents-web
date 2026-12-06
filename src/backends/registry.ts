/**
 * Backend registry (design D3): settings-menu entries per backend id.
 * An entry is listed only when its backend is in the runtime config. Its `path` is where the menu leads:
 * a settings page lives at `/settings/<id>` (settingsPath); sessions, tasks, specs, approvals and mindmaps are top-level.
 *
 * Reserved `order` slots (lower sorts first):
 *   10 Sessions  (configuration-improvements)
 *   20 Webhooks  (agents-webhook-microservice)
 *   30 Schedules (agents-schedule-microservice)
 *   35 Chats     (agents-matrix-connector)
 *   38 Tasks     (agents-taskboard, top-level: the entry leads to /tasks)
 *   39 Specs     (agents-taskboard, top-level: the entry leads to /specs)
 *   40 Presets   (orchestrator, registered below)
 *   41 Mindmaps (agents-mindmap, top-level: the entry leads to /mindmaps)
 *   42 Proposals (orchestrator, preset change proposals)
 *   43 Vault     (agents-vault, secret env entries)
 *   44 Approvals (agents-taskboard, top-level: the entry leads to /approvals)
 *   45 Backups   (orchestrator, named, versioned S3 backups)
 *   46 Volumes   (orchestrator, project-labelled shared storage)
 *   47 Spec prompt (orchestrator, spec start prompt template)
 *   50 Usage (agents-usage)
 *   55 History (agents-history)
 *   60 Devices (agents-app-connector admin API)
 *   62 Projects (orchestrator, project buckets)
 */
import { useMemo, type ComponentType } from 'react'
import { getConfig, type RuntimeConfig } from '../config/backends'
import { settingsPath } from './paths'
import { webhooksMenu } from '../webhooks/menu'
import { schedulesMenu } from '../schedules/menu'
import { chatsMenu } from '../matrix/menu'
import { devicesMenu } from '../devices/menu'
import { backupsMenu } from '../backups/menu'
import { usageMenu } from '../usage/menu'
import { historyMenu } from '../history/menu'
import { tasksMenu } from '../tasks/menu'
import { specsMenu } from '../specs/menu'
import { approvalsMenu } from '../approvals/menu'
import { proposalsMenu } from '../proposals/menu'
import { volumesMenu } from '../volumes/menu'
import { vaultMenu } from '../vault/menu'
import { mindmapMenu } from '../mindmap/menu'
import { projectsMenu } from '../projects/menu'
import { specStartMenu } from '../specstart/menu'
import { PresetsPage } from '../presets/PresetsPage'

export interface MenuEntry {
  id: string
  label: string
  order: number
  backend: string
  /** Where the menu entry leads (pushed on click). */
  path: string
  /** The page a settings section renders at `path`; a top-level section has its own routes instead. */
  Page?: ComponentType<{ onBack: () => void }>
}

export const BACKEND_MENUS: Record<string, MenuEntry[]> = {
  orchestrator: [
    { id: 'sessions', label: 'Sessions', order: 10, backend: 'orchestrator', path: '/sessions' },
    { id: 'presets', label: 'Presets', order: 40, backend: 'orchestrator', path: settingsPath('presets'), Page: PresetsPage },
    proposalsMenu,
    backupsMenu,
    volumesMenu,
    projectsMenu,
    specStartMenu,
  ],
  taskboard: [tasksMenu, specsMenu, approvalsMenu],
  webhooks: [webhooksMenu],
  schedules: [schedulesMenu],
  matrix: [chatsMenu],
  devices: [devicesMenu],
  usage: [usageMenu],
  history: [historyMenu],
  vault: [vaultMenu],
  mindmap: [mindmapMenu],
}

export function menuEntries(config: RuntimeConfig): MenuEntry[] {
  const entries: MenuEntry[] = []
  for (const { id } of config.backends) {
    const registered = BACKEND_MENUS[id]
    if (registered === undefined) console.warn(`backend "${id}" is configured but registers no menu entries`)
    else entries.push(...registered)
  }
  return entries.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
}

/** The menu entries of the runtime config, computed once per config. */
export function useMenuEntries(): MenuEntry[] {
  const config = getConfig()
  return useMemo(() => menuEntries(config), [config])
}
