import type { MenuEntry } from '../backends/registry'

/** Specs is top-level: the menu entry leads to its own routes. */
export const specsMenu: MenuEntry = {
  id: 'specs',
  label: 'Specs',
  order: 39,
  backend: 'taskboard',
  path: '/specs',
}
