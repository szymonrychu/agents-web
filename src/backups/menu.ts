import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { BackupsPage } from './BackupsPage'

export const backupsMenu: MenuEntry = {
  id: 'backups',
  label: 'Backups',
  order: 45,
  backend: 'orchestrator',
  path: settingsPath('backups'),
  Page: BackupsPage,
}
