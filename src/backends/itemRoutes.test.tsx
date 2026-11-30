// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { loadConfig, resetConfig } from '../config/backends'
import { setViewport } from '../test/viewport'
import { SettingsRoute } from './SettingsRoute'

const TS = '2026-11-01T10:00:00Z'
const api = vi.hoisted(() => ({
  listPresets: vi.fn(),
  listEntries: vi.fn(),
  listProposals: vi.fn(),
  getProposal: vi.fn(),
  listSchedules: vi.fn(),
  listBackups: vi.fn(),
}))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), listPresets: api.listPresets }))
vi.mock('../vault/api', async (orig) => ({ ...(await orig<typeof import('../vault/api')>()), listEntries: api.listEntries }))
vi.mock('../proposals/api', async (orig) => ({ ...(await orig<typeof import('../proposals/api')>()), listProposals: api.listProposals, getProposal: api.getProposal }))
vi.mock('../schedules/api', async (orig) => ({ ...(await orig<typeof import('../schedules/api')>()), listSchedules: api.listSchedules }))
vi.mock('../api/backups', async (orig) => ({ ...(await orig<typeof import('../api/backups')>()), listBackups: api.listBackups }))
vi.mock('../projects/api', () => ({ listProjects: vi.fn().mockResolvedValue([]) }))
// The open item's own panel is a stub naming it; those components have their own tests.
vi.mock('../presets/PresetForm', () => ({ PresetForm: (p: { preset?: { id: string } }) => <p>{p.preset ? `open preset ${p.preset.id}` : 'new preset form'}</p> }))
vi.mock('../vault/DetailPanel', () => ({ DetailPanel: (p: { entryId: string }) => <p>{`open entry ${p.entryId}`}</p> }))
vi.mock('../proposals/ProposalReviewDialog', () => ({ ProposalReviewDialog: (p: { proposal: { id: number } }) => <p>{`open proposal ${p.proposal.id}`}</p> }))
vi.mock('../schedules/ScheduleRuns', () => ({ ScheduleRuns: (p: { scheduleId: string }) => <p>{`open runs ${p.scheduleId}`}</p> }))
vi.mock('../backups/VersionsPanel', () => ({ VersionsPanel: (p: { name: string }) => <p>{`open versions ${p.name}`}</p> }))
vi.mock('../backups/CleanupSettingsCard', () => ({ CleanupSettingsCard: () => null }))

const preset = { id: 'p1', name: 'Alpha', project: 'default', labels: [], spec: {}, is_default: false }
const entry = { id: 'e1', name: 'Token', description: '', labels: [], envs: [], version: 1 }
const proposal = { id: 7, kind: 'preset', target_name: 'Alpha', proposer_slug: 'x', status: 'open', revision: 1, created_at: TS }
const schedule = { id: 's1', name: 'Nightly', cron: '0 1 * * *', timezone: 'UTC', preset_id: 'p1', prompt: '', enabled: true, next_fires: [], last_run: null }
const backup = { name: 'cache-a', protected: false, version_count: 1, referenced_by: [], current: null }

// section, item id, the list's open button, the text the open item shows
const SECTIONS = [
  ['presets', 'p1', 'Edit Alpha', 'open preset p1'],
  ['vault', 'e1', 'Details', 'open entry e1'],
  ['proposals', '7', /Alpha/, 'open proposal 7'],
  ['schedules', 's1', 'Show runs of Nightly', 'open runs s1'],
  ['backups', 'cache-a', 'Versions cache-a', 'open versions cache-a'],
] as const

function at(path: string) {
  const router = createMemoryRouter([{ path: '/settings/:section/*', element: <SettingsRoute /> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

beforeAll(async () => {
  const backends = ['orchestrator', 'vault', 'schedules'].map((id) => ({ id, label: id, basePath: `/${id}` }))
  await loadConfig((async () => ({ ok: true, json: async () => ({ backends }) })) as unknown as typeof fetch)
  return resetConfig
})
beforeEach(() => {
  setViewport(1440)
  api.listPresets.mockResolvedValue([preset])
  api.listEntries.mockResolvedValue([entry])
  api.listProposals.mockResolvedValue([proposal])
  api.getProposal.mockImplementation(async (id: number) => {
    if (id !== 7) throw new Error('not found')
    return proposal
  })
  api.listSchedules.mockResolvedValue([schedule])
  api.listBackups.mockResolvedValue({ items: [backup], next_cursor: null })
})
afterEach(cleanup)

describe.each(SECTIONS)('/settings/%s item route', (section, id, openLabel, shows) => {
  test('a deep link opens the item', async () => {
    at(`/settings/${section}/${id}`)
    expect(await screen.findByText(shows)).toBeTruthy()
  })

  test('an unknown id renders not found once loaded', async () => {
    at(`/settings/${section}/nope`)
    expect(await screen.findByTestId('not-found')).toBeTruthy()
  })

  test('opening pushes the item path, Back returns to the list, ?project= is kept', async () => {
    const router = at(`/settings/${section}?project=alpha`)
    fireEvent.click(await screen.findByRole(section === 'proposals' ? 'row' : 'button', { name: openLabel }))
    expect(await screen.findByText(shows)).toBeTruthy()
    expect(router.state.location.pathname + router.state.location.search).toBe(`/settings/${section}/${id}?project=alpha`)
    await act(async () => router.navigate(-1))
    expect(router.state.location.pathname).toBe(`/settings/${section}`)
    await waitFor(() => expect(screen.queryByText(shows)).toBeNull())
  })
})
