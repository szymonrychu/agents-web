import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { DevicesPage } from './DevicesPage'

export const devicesMenu: MenuEntry = {
  id: 'devices',
  label: 'Devices',
  order: 60,
  backend: 'devices',
  path: settingsPath('devices'),
  Page: DevicesPage,
}
