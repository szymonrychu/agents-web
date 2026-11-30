import type { MenuEntry } from '../backends/registry'

/** Tasks is top-level: the menu entry leads to its own routes. */
export const tasksMenu: MenuEntry = {
  id: 'tasks',
  label: 'Tasks',
  order: 38,
  backend: 'taskboard',
  path: '/tasks',
}
