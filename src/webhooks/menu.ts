import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { WebhooksPage } from './WebhooksPage'

export const webhooksMenu: MenuEntry = {
  id: 'webhooks',
  label: 'Webhooks',
  order: 20,
  backend: 'webhooks',
  path: settingsPath('webhooks'),
  Page: WebhooksPage,
}
