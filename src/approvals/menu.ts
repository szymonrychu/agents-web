import type { MenuEntry } from '../backends/registry'

/** Approvals is top-level: the menu entry leads to its own routes. */
export const approvalsMenu: MenuEntry = {
  id: 'approvals',
  label: 'Approvals',
  order: 44,
  backend: 'taskboard',
  path: '/approvals',
}
