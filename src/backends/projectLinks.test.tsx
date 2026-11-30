// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { RoomsTable } from '../matrix/RoomsTable'
import type { RoomView } from '../matrix/api'
import { ScheduleRuns } from '../schedules/ScheduleRuns'
import { theme } from '../theme'
import { setViewport } from '../test/viewport'
import { VolumeDetailDrawer } from '../volumes/VolumeDetailDrawer'
import { keepProject } from './paths'

const api = vi.hoisted(() => ({ listScheduleRuns: vi.fn() }))
vi.mock('../schedules/api', async (orig) => ({ ...(await orig<typeof import('../schedules/api')>()), ...api }))
const vol = vi.hoisted(() => ({ getVolume: vi.fn(), volumeEvents: vi.fn() }))
vi.mock('../volumes/api', async (orig) => ({ ...(await orig<typeof import('../volumes/api')>()), ...vol }))
vi.mock('../projects/api', () => ({ listProjects: vi.fn().mockResolvedValue([]) }))

const TS = '2026-11-01T10:00:00Z'
const room = { room_id: '!a', name: 'Alice', kind: 'dm', access: { state: 'allowed', reason: null, rule_id: null }, session: { id: 'sid-1', slug: 'agent-x', status: 'active' }, member_count: 2, queued: 0, last_event_at: null, effective_trigger: 'all' } as unknown as RoomView
const rooms = <RoomsTable rooms={[room]} kind="" access="" presets={{}} onKind={() => {}} onAccess={() => {}} onSelect={() => {}} />
const runs = <ScheduleRuns scheduleId="s1" timezone="UTC" refreshKey={0} />
const drawer = <VolumeDetailDrawer volumeId="v1" caps={undefined as never} onClose={() => {}} onChanged={() => {}} />

beforeEach(() => {
  setViewport(1440)
  api.listScheduleRuns.mockResolvedValue([{ id: 'r1', schedule_id: 's1', fire_time: TS, trigger: 'manual', status: 'handled', reason: null, session_id: 'sid-1', session_slug: 'agent-x', created_at: TS, updated_at: TS }])
  vol.getVolume.mockResolvedValue({ id: 'v1', name: 'data', projects: [], description: '', labels: [], exclude: [], size: '1Gi', storage_class: 'x', state: 'ready', state_reason: null, attachments: 0, mounted: 0, current_version: null, content_version: null, last_save_at: null, created_at: TS, presets: [], claims: [], versions: [{ id: 'ver-1', created_at: TS, origin: 'save', live: false }] })
  vol.volumeEvents.mockResolvedValue({ items: [], next_cursor: null })
})
afterEach(cleanup)

describe('links from settings pages keep ?project=', () => {
  test.each([
    ['Chats room session', rooms, 'agent-x', '/sessions/sid-1'],
    ['Schedule run session', runs, 'agent-x', '/sessions/sid-1'],
    ['Volume backups', drawer, 'Open in Backups', '/settings/backups/volume-data'],
  ])('%s', async (_name, ui, label, path) => {
    render(<ThemeProvider theme={theme}><MemoryRouter initialEntries={['/settings/x?project=alpha&view=junk']}>{ui}</MemoryRouter></ThemeProvider>)
    const link = await screen.findByRole('link', { name: label })
    expect(link.getAttribute('href')).toBe(`${path}${path.includes('?') ? '&' : '?'}project=alpha`)
  })
})

describe('keepProject', () => {
  test.each([
    ['/sessions', '?project=a%20b', '/sessions?project=a%20b'],
    ['/settings/backups/x?q=1', '?project=a', '/settings/backups/x?q=1&project=a'],
    ['/sessions', '?view=1', '/sessions'],
  ])('%s with %s', (path, search, want) => expect(keepProject(path, search)).toBe(want))
})
