import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { SchedulesPage } from './SchedulesPage'

export const schedulesMenu: MenuEntry = {
  id: 'schedules',
  label: 'Schedules',
  order: 30,
  backend: 'schedules',
  path: settingsPath('schedules'),
  Page: SchedulesPage,
}
