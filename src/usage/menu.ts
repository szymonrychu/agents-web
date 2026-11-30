import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { UsagePage } from './UsagePage'

export const usageMenu: MenuEntry = {
  id: 'usage',
  label: 'Usage',
  order: 50,
  backend: 'usage',
  path: settingsPath('usage'),
  Page: UsagePage,
}
