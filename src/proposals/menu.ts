import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { ProposalsPage } from './ProposalsPage'

export const proposalsMenu: MenuEntry = {
  id: 'proposals',
  label: 'Proposals',
  order: 42,
  backend: 'orchestrator',
  path: settingsPath('proposals'),
  Page: ProposalsPage,
}
