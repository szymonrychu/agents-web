import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { VolumesPage } from './VolumesPage'

export const volumesMenu: MenuEntry = {
  id: 'volumes',
  label: 'Volumes',
  order: 46,
  backend: 'orchestrator',
  path: settingsPath('volumes'),
  Page: VolumesPage,
}
