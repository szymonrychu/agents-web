import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { HistoryPage } from './HistoryPage'

export const historyMenu: MenuEntry = {
  id: 'history',
  label: 'History',
  order: 55,
  backend: 'history',
  path: settingsPath('history'),
  Page: HistoryPage,
}
