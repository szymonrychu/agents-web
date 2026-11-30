import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { VaultPage } from './VaultPage'

export const vaultMenu: MenuEntry = {
  id: 'vault',
  label: 'Vault',
  order: 43,
  backend: 'vault',
  path: settingsPath('vault'),
  Page: VaultPage,
}
