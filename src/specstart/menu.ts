import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { SpecStartTemplatePage } from './SpecStartTemplatePage'

export const specStartMenu: MenuEntry = {
  id: 'spec-prompt',
  label: 'Spec prompt',
  order: 47,
  backend: 'orchestrator',
  path: settingsPath('spec-prompt'),
  Page: SpecStartTemplatePage,
}
