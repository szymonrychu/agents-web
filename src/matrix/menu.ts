import { settingsPath } from '../backends/paths'
import type { MenuEntry } from '../backends/registry'
import { ChatsPage } from './ChatsPage'

export const chatsMenu: MenuEntry = {
  id: 'chats',
  label: 'Chats',
  order: 35,
  backend: 'matrix',
  path: settingsPath('chats'),
  Page: ChatsPage,
}
