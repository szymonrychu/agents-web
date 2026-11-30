// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { loadConfig, resetConfig } from '../config/backends'
import { SettingsRoute } from './SettingsRoute'

// The pages have their own tests; here each is a stub naming itself, with its Back button.
const stub = vi.hoisted(() => (name: string) => ({
  [name]: ({ onBack }: { onBack: () => void }) => (
    <>
      <h1>{name}</h1>
      <button onClick={onBack}>Back</button>
    </>
  ),
}))
vi.mock('../presets/PresetsPage', () => stub('PresetsPage'))
vi.mock('../proposals/ProposalsPage', () => stub('ProposalsPage'))
vi.mock('../backups/BackupsPage', () => stub('BackupsPage'))
vi.mock('../volumes/VolumesPage', () => stub('VolumesPage'))
vi.mock('../projects/ProjectsPage', () => stub('ProjectsPage'))
vi.mock('../webhooks/WebhooksPage', () => stub('WebhooksPage'))
vi.mock('../schedules/SchedulesPage', () => stub('SchedulesPage'))
vi.mock('../matrix/ChatsPage', () => stub('ChatsPage'))
vi.mock('../devices/DevicesPage', () => stub('DevicesPage'))
vi.mock('../usage/UsagePage', () => stub('UsagePage'))
vi.mock('../history/HistoryPage', () => stub('HistoryPage'))
vi.mock('../vault/VaultPage', () => stub('VaultPage'))

const BACKENDS = ['orchestrator', 'webhooks', 'schedules', 'matrix', 'devices', 'usage', 'history', 'vault']

function at(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/settings/:section', element: <SettingsRoute /> },
      { path: '/sessions', element: <p>sessions list</p> },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeAll(async () => {
  const backends = BACKENDS.map((id) => ({ id, label: id, basePath: `/${id}` }))
  await loadConfig((async () => ({ ok: true, json: async () => ({ backends }) })) as unknown as typeof fetch)
  return resetConfig
})
afterEach(cleanup)

describe('settings routes', () => {
  test.each([
    ['presets', 'PresetsPage'],
    ['proposals', 'ProposalsPage'],
    ['backups', 'BackupsPage'],
    ['volumes', 'VolumesPage'],
    ['projects', 'ProjectsPage'],
    ['webhooks', 'WebhooksPage'],
    ['schedules', 'SchedulesPage'],
    ['chats', 'ChatsPage'],
    ['devices', 'DevicesPage'],
    ['usage', 'UsagePage'],
    ['history', 'HistoryPage'],
    ['vault', 'VaultPage'],
  ])('/settings/%s renders %s on a fresh load', (section, page) => {
    at(`/settings/${section}`)
    expect(screen.getByRole('heading', { name: page })).toBeTruthy()
  })

  test.each(['nope', 'sessions', 'tasks'])('/settings/%s renders not found', (section) => {
    at(`/settings/${section}`)
    expect(screen.getByTestId('not-found')).toBeTruthy()
  })

  test('Back on a fresh load opens the sessions list, keeping ?project=', async () => {
    const router = at('/settings/usage?project=default')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Back' })))
    expect(router.state.location.pathname + router.state.location.search).toBe('/sessions?project=default')
  })
})
