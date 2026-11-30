import type { MenuEntry } from '../backends/registry'

/** Mindmaps is a routed page (lazy chunk): opening the settings entry navigates to it. */
export const mindmapMenu: MenuEntry = {
  id: 'mindmaps',
  label: 'Mindmaps',
  order: 41,
  backend: 'mindmap',
  path: '/mindmaps',
}
