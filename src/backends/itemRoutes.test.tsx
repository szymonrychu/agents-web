// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError } from '../api/client'
import { ProjectProvider } from '../projects/ProjectContext'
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
  runScheduleNow: vi.fn(),
  listEndpoints: vi.fn(),
  getMeta: vi.fn(),
  listVolumes: vi.fn(),
  getProject: vi.fn(),
  listProjects: vi.fn(),
  listRooms: vi.fn(),
  getRoom: vi.fn(),
  listSessions: vi.fn(),
  getSession: vi.fn(),
}))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), listPresets: api.listPresets }))
vi.mock('../vault/api', async (orig) => ({ ...(await orig<typeof import('../vault/api')>()), listEntries: api.listEntries }))
vi.mock('../proposals/api', async (orig) => ({ ...(await orig<typeof import('../proposals/api')>()), listProposals: api.listProposals, getProposal: api.getProposal }))
vi.mock('../schedules/api', async (orig) => ({ ...(await orig<typeof import('../schedules/api')>()), listSchedules: api.listSchedules, runScheduleNow: api.runScheduleNow }))
vi.mock('../api/backups', async (orig) => ({ ...(await orig<typeof import('../api/backups')>()), listBackups: api.listBackups }))
vi.mock('../webhooks/api', async (orig) => ({ ...(await orig<typeof import('../webhooks/api')>()), listEndpoints: api.listEndpoints, getMeta: api.getMeta, listEvents: async () => [] }))
vi.mock('../volumes/api', async (orig) => ({ ...(await orig<typeof import('../volumes/api')>()), listVolumes: api.listVolumes, getMeta: api.getMeta }))
vi.mock('../projects/api', async (orig) => ({ ...(await orig<typeof import('../projects/api')>()), listProjects: api.listProjects, getProject: api.getProject, projectsSummary: async () => [] }))
vi.mock('../matrix/api', async (orig) => ({ ...(await orig<typeof import('../matrix/api')>()), getMeta: async () => ({ user_id: '@bot:hs', sync: { healthy: true, last_sync_at: null } }), listRooms: api.listRooms, getRoom: api.getRoom, listRules: async () => ({ allow: [], deny: [] }) }))
vi.mock('../history/api', async (orig) => ({ ...(await orig<typeof import('../history/api')>()), listSessions: api.listSessions, getSession: api.getSession, listRecords: async () => ({ records: [], has_more_before: false, next_after_id: null }) }))
vi.mock('../history/RetentionCard', () => ({ RetentionCard: () => null }))
vi.mock('../matrix/PreamblePanel', () => ({ PreamblePanel: () => null }))
vi.mock('../matrix/DefaultPreset', () => ({ DefaultPreset: () => null }))
vi.mock('../matrix/RoomMessages', () => ({ RoomMessages: () => null }))
vi.mock('../volumes/VolumeDetailDrawer', () => ({ VolumeDetailDrawer: (p: { volumeId: string }) => <p>{`open volume ${p.volumeId}`}</p> }))
vi.mock('../webhooks/EndpointFormDialog', () => ({ EndpointFormDialog: (p: { open: boolean; mode: string; endpoint?: { id: number } }) => (p.open && p.mode === 'edit' ? <p>{`open endpoint ${p.endpoint?.id}`}</p> : null) }))
// The open item's own panel is a stub naming it; those components have their own tests.
vi.mock('../presets/PresetForm', () => ({ PresetForm: (p: { preset?: { id: string } }) => <p>{p.preset ? `open preset ${p.preset.id}` : 'new preset form'}</p> }))
vi.mock('../vault/DetailPanel', () => ({ DetailPanel: (p: { entryId: string }) => <p>{`open entry ${p.entryId}`}</p> }))
vi.mock('../proposals/ProposalReviewDialog', () => ({ ProposalReviewDialog: (p: { proposal: { id: number } }) => <p>{`open proposal ${p.proposal.id}`}</p> }))
vi.mock('../schedules/ScheduleRuns', () => ({ ScheduleRuns: (p: { scheduleId: string }) => <p>{`open runs ${p.scheduleId}`}</p> }))
vi.mock('../backups/VersionsPanel', () => ({ VersionsPanel: (p: { name: string }) => <p>{`open versions ${p.name}`}</p> }))
vi.mock('../backups/CleanupSettingsCard', () => ({ CleanupSettingsCard: () => null }))

const preset = { id: 'p1', name: 'Alpha', project: 'alpha', labels: [], spec: {}, is_default: false }
const entry = { id: 'e1', name: 'Token', description: '', labels: [], envs: [], version: 1 }
const proposal = { id: 7, kind: 'preset', target_name: 'Alpha', proposer_slug: 'x', status: 'open', revision: 1, created_at: TS }
const schedule = { id: 's1', name: 'Nightly', cron: '0 1 * * *', timezone: 'UTC', preset_id: 'p1', prompt: '', enabled: true, next_fires: [], last_run: null }
const endpoint = { id: 3, suffix: 'gh', url: 'https://h/webhook/gh', type: 'github-pr', preset_id: 'p1', prompt_template: null, filters: { allow: [], deny: [] }, last_event_at: null, created_at: TS, credentials_rotated_at: null, auth_mode: 'basic', username: 'u' }
const volume = { id: 'v1', name: 'data', projects: ['alpha'], size: '1Gi', storage_class: 'fast', state: 'Bound', state_reason: null, attachments: 0, mounted: 0, last_save_at: null }
const project = { slug: 'alpha', name: 'Alpha Project', description: 'About', archived: false, created_at: TS, updated_at: TS, presets: 1, sessions: 1 }
const room = { room_id: '!r1:hs', alias: null, name: 'Family', kind: 'dm', membership: 'join', encrypted: false, message_request: false, member_count: 2, access: { state: 'allowed', reason: 'rule', rule_id: 1 }, preset_id: 'p1', trigger: null, effective_preset_id: 'p1', effective_trigger: 'all', queued: 0, last_event_at: null, session: null, agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false, binding: null, pending: { allowed: true, denied_count: 0, denied_senders: [], invited: false, inviter: null, last_denied_at: null, message_request: false }, members: [] }
const hist = { id: 1, session_id: 'h-1', slug: 'slug-1', preset_id: null, preset_name: 'Hist preset', created_by_service: null, created_by_session: null, created_at: TS, discarded_at: TS, record_counts: {}, bytes: 10, hits: null, matches: [], session: {}, agents: [] }
const backup = { name: 'cache-a', protected: false, version_count: 1, referenced_by: [], current: null }

// section, item id, the list's open button, the text the open item shows
const SECTIONS = [
  ['presets', 'p1', 'Edit Alpha', 'open preset p1'],
  ['vault', 'e1', 'Details', 'open entry e1'],
  ['proposals', '7', /Alpha/, 'open proposal 7'],
  ['schedules', 's1', 'Show runs of Nightly', 'open runs s1'],
  ['backups', 'cache-a', 'Versions cache-a', 'open versions cache-a'],
  ['webhooks', '3', 'Edit', 'open endpoint 3'],
  ['volumes', 'v1', 'Details of data', 'open volume v1'],
  ['projects', 'alpha', 'Edit', 'Edit alpha'],
  ['chats', '!r1:hs', /Family/, '!r1:hs'],
  ['history', 'h-1', /slug-1/, 'Preset: Hist preset'],
] as const

// sections whose list rows are clickable rows, not buttons
const ROW_SECTIONS = ['proposals', 'chats', 'history']

function at(path: string) {
  const router = createMemoryRouter([{ path: '/settings/:section/*', element: <ProjectProvider><SettingsRoute /></ProjectProvider> }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

beforeAll(async () => {
  const backends = ['orchestrator', 'vault', 'schedules', 'webhooks', 'matrix', 'history', 'usage'].map((id) => ({ id, label: id, basePath: `/${id}` }))
  await loadConfig((async () => ({ ok: true, json: async () => ({ backends }) })) as unknown as typeof fetch)
  return resetConfig
})
beforeEach(() => {
  setViewport(1440)
  api.listPresets.mockResolvedValue([preset])
  api.listEntries.mockResolvedValue([entry])
  api.listProposals.mockResolvedValue([proposal])
  api.getProposal.mockImplementation(async (id: number) => {
    if (id !== 7) throw new ApiError(404, 'proposal_not_found', 'not found')
    return proposal
  })
  api.listSchedules.mockResolvedValue([schedule])
  api.listBackups.mockResolvedValue({ items: [backup], next_cursor: null })
  api.listEndpoints.mockResolvedValue([endpoint])
  api.getMeta.mockResolvedValue({ filter_fields: {}, caps: undefined })
  api.listVolumes.mockResolvedValue([volume])
  api.listProjects.mockResolvedValue([project])
  api.getProject.mockImplementation(async (slug: string) => {
    if (slug !== 'alpha') throw new ApiError(404, 'project_not_found', 'not found')
    return project
  })
  api.listRooms.mockResolvedValue([room])
  api.getRoom.mockImplementation(async (id: string) => {
    if (id !== '!r1:hs') throw new ApiError(404, 'room_not_found', 'not found')
    return room
  })
  api.listSessions.mockResolvedValue([hist])
  api.getSession.mockImplementation(async (id: string) => {
    if (id !== 'h-1') throw new ApiError(404, 'not_found', 'not found')
    return hist
  })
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
    expect(screen.queryByRole('button', { name: openLabel })).toBeNull()
    expect(screen.queryByRole('row', { name: openLabel })).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })

  test('opening pushes the item path, Back returns to the list, ?project= is kept', async () => {
    const router = at(`/settings/${section}?project=alpha`)
    if (section === 'history') fireEvent.click(await screen.findByRole('button', { name: 'Search' }))
    fireEvent.click(await screen.findByRole(ROW_SECTIONS.includes(section) ? 'row' : 'button', { name: openLabel }))
    expect(await screen.findByText(shows)).toBeTruthy()
    expect(router.state.location.pathname + router.state.location.search).toBe(`/settings/${section}/${encodeURIComponent(id)}?project=alpha`)
    await act(async () => router.navigate(-1))
    expect(router.state.location.pathname).toBe(`/settings/${section}`)
    await waitFor(() => expect(screen.queryByText(shows)).toBeNull())
  })
})

describe('closing an item', () => {
  test('replaces its entry, so Back never reopens it', async () => {
    const router = at('/settings/schedules?project=alpha')
    fireEvent.click(await screen.findByRole('button', { name: 'Show runs of Nightly' }))
    expect(await screen.findByText('open runs s1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hide runs of Nightly' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/schedules'))
    expect(router.state.location.search).toBe('?project=alpha')
    await act(async () => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/settings/schedules')
    expect(screen.queryByText('open runs s1')).toBeNull()
  })
})

describe('item route edge cases', () => {
  test('Run now on the open schedule keeps one panel and Hide closes it', async () => {
    api.runScheduleNow.mockResolvedValue({})
    const router = at('/settings/schedules/s1')
    expect(await screen.findByText('open runs s1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Run Nightly now' }))
    await waitFor(() => expect(api.runScheduleNow).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: 'Hide runs of Nightly' }))
    await waitFor(() => expect(screen.queryByText('open runs s1')).toBeNull())
    expect(router.state.location.pathname).toBe('/settings/schedules')
  })

  test('Run now opens that schedule by path', async () => {
    api.runScheduleNow.mockResolvedValue({})
    const router = at('/settings/schedules')
    fireEvent.click(await screen.findByRole('button', { name: 'Run Nightly now' }))
    expect(await screen.findByText('open runs s1')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/settings/schedules/s1')
  })

  test('a schedule outside the selected project is not found', async () => {
    api.listPresets.mockResolvedValue([{ ...preset, project: 'other' }])
    at('/settings/schedules/s1?project=alpha')
    expect(await screen.findByTestId('not-found')).toBeTruthy()
  })

  test('Back from one backup to another never flashes not found', async () => {
    api.listBackups.mockImplementation(async ({ q }: { q?: string }) =>
      q === 'cache-b' ? new Promise(() => {}) : { items: [{ ...backup, name: q ?? 'cache-a' }], next_cursor: null })
    const router = at('/settings/backups/cache-a')
    expect(await screen.findByText('open versions cache-a')).toBeTruthy()
    await act(async () => router.navigate('/settings/backups/cache-b'))
    expect(screen.queryByTestId('not-found')).toBeNull()
  })

  test('a failed proposal fetch that is not a 404 is not "not found"', async () => {
    api.getProposal.mockRejectedValue(new Error('boom'))
    at('/settings/proposals/7')
    expect(await screen.findByText('Could not load the proposal')).toBeTruthy()
    expect(screen.queryByTestId('not-found')).toBeNull()
  })

  test('a schedule is not found when the preset index is empty under a project', async () => {
    api.listPresets.mockResolvedValue([])
    at('/settings/schedules/s1?project=alpha')
    expect(await screen.findByTestId('not-found')).toBeTruthy()
  })

  test.each([['schedules', 's1'], ['webhooks', '3']])('a failed preset load under a project shows the error, not not found (%s)', async (section, id) => {
    api.listPresets.mockRejectedValue(new Error('presets down'))
    at(`/settings/${section}/${id}?project=alpha`)
    expect(await screen.findByText(/presets down/)).toBeTruthy()
    expect(screen.queryByTestId('not-found')).toBeNull()
  })

  test('a volumes list error does not open the drawer or judge the id', async () => {
    api.listVolumes.mockRejectedValue(new Error('volumes down'))
    at('/settings/volumes/v1')
    expect(await screen.findByText(/volumes down/)).toBeTruthy()
    expect(screen.queryByText('open volume v1')).toBeNull()
    expect(screen.queryByTestId('not-found')).toBeNull()
  })

  test('Back from a history deep link lists sessions instead of an empty page', async () => {
    const router = at('/settings/history/h-1')
    expect(await screen.findByText('Preset: Hist preset')).toBeTruthy()
    await act(async () => router.navigate('/settings/history'))
    expect(await screen.findByRole('row', { name: /slug-1/ })).toBeTruthy()
  })

  test('an unknown chat renders not found in place of the rooms list', async () => {
    at('/settings/chats/nope')
    expect(await screen.findByTestId('not-found')).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Rooms' })).toBeNull()
  })

  test('a path below a section without items is not found', async () => {
    at('/settings/usage/x')
    expect(await screen.findByTestId('not-found')).toBeTruthy()
  })
})
