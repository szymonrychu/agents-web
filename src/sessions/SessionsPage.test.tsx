// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SessionView } from '../api/client'
import { setViewport } from '../test/viewport'
import { theme } from '../theme'
import { SessionsPage } from './SessionsPage'

const ctx = vi.hoisted(() => ({ project: null as string | null, projects: [] as { slug: string; name: string }[] }))
vi.mock('../projects/ProjectContext', () => ({ useProject: () => ({ ...ctx, setProject: () => {} }) }))
const api = vi.hoisted(() => ({ listSessions: vi.fn(), deleteSession: vi.fn(), getMeta: vi.fn(), createSession: vi.fn(), listPresets: vi.fn(), moveSessionProject: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...api }))

vi.mock('./NewSessionDialog', () => ({
  NewSessionDialog: (p: { open: boolean; onClose: () => void; onCreated: (c: SessionView) => void }) =>
    p.open ? (
      <div role="dialog" aria-label="New session stub">
        <button onClick={() => p.onCreated(session('c-new', 'fresh', null))}>Create</button>
        <button onClick={p.onClose}>Close</button>
      </div>
    ) : null,
}))

const session = (id: string, slug: string, closes_at: string | null, preset_name: string | null = 'Default'): SessionView =>
  ({
    backup: { entries: [], workdir: false, transcripts: false, reason: 'no_session_cache', last_transcripts_backup: null }, closes_at, created_at: '2026-01-01T10:00:00Z', desired: 'active', generation: 1, id, observed_generation: 1, preset_name, project: 'default', slug, spec: {}, status: {},
    summary: { auto_compact_pct: 80, context_pct_max: 10, failed: 0, queued: 0, ready: 2, replicas: 3, state: 'working' },
  }) as unknown as SessionView

const NOW = new Date('2026-01-01T12:00:00Z').getTime()
const LIST = [session('c1', 'alpha', '2026-01-01T14:30:00Z'), session('c2', 'beta', null, null)]

const wrap = (onOpen = vi.fn()) => ({ onOpen, ...render(<ThemeProvider theme={theme}><SessionsPage onOpen={onOpen} /></ThemeProvider>) })
const row = (slug: string) => screen.getAllByRole('row').find((r) => within(r).queryByRole('button', { name: `Open ${slug}` }))!

beforeEach(() => {
  setViewport(1440)
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
  Object.values(api).forEach((f) => f.mockReset())
  api.listSessions.mockResolvedValue(LIST)
  api.deleteSession.mockResolvedValue(LIST[0])
  api.getMeta.mockResolvedValue({ discard_hook: 'none' })
  api.listPresets.mockResolvedValue([])
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SessionsPage', () => {
  test('filters by the selected project and shows each sessions project', async () => {
    ctx.project = 'infra'
    api.listSessions.mockResolvedValue([{ ...LIST[0], project: 'infra' }])
    wrap()
    await screen.findByText('alpha')
    expect(api.listSessions).toHaveBeenLastCalledWith([], 'infra')
    expect(within(row('alpha')).getByText('infra', { selector: '.MuiChip-label' })).toBeTruthy()
    ctx.project = null
  })

  test('Effective spec opens the panel with the sessions origins', async () => {
    api.listSessions.mockResolvedValue([{ ...LIST[0], spec: { model: 'opus' }, overrides: { model: { value: 'opus', origin: 'manual' } } }])
    wrap()
    await screen.findByText('alpha')
    await userEvent.click(within(row('alpha')).getByRole('button', { name: 'Effective spec of alpha' }))
    expect(within(await screen.findByTestId('spec-model')).getByText('manual')).toBeTruthy()
  })

  test('the effective spec panel follows list refreshes and closes when the session is gone', async () => {
    api.listSessions.mockResolvedValue([{ ...LIST[0], spec: { model: 'opus' } }])
    wrap()
    await screen.findByText('alpha')
    await userEvent.click(within(row('alpha')).getByRole('button', { name: 'Effective spec of alpha' }))
    expect(within(await screen.findByTestId('spec-model')).getByText('opus')).toBeTruthy()
    api.listSessions.mockResolvedValue([{ ...LIST[0], spec: { model: 'sonnet' } }])
    fireEvent.click(screen.getByText('New session', { selector: 'button' }))
    fireEvent.click(screen.getByText('Create'))
    await waitFor(() => expect(within(screen.getByTestId('spec-model')).getByText('sonnet')).toBeTruthy())
    api.listSessions.mockResolvedValue([LIST[1]])
    fireEvent.click(screen.getByText('New session', { selector: 'button' }))
    fireEvent.click(screen.getByText('Create'))
    await waitFor(() => expect(screen.queryByTestId('spec-model')).toBeNull())
  })

  test('Move to project opens the dialog and reloads after a move', async () => {
    api.moveSessionProject.mockResolvedValue(LIST[0])
    ctx.projects = [{ slug: 'default', name: 'Default' }, { slug: 'infra', name: 'Infra' }]
    wrap()
    await screen.findByText('alpha')
    await userEvent.click(within(row('alpha')).getByRole('button', { name: 'Move alpha to project' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Project' }))
    await userEvent.click(screen.getByRole('option', { name: 'Infra' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(api.moveSessionProject).toHaveBeenCalledWith('c1', 'infra'))
    await waitFor(() => expect(api.listSessions).toHaveBeenCalledTimes(2))
    ctx.projects = []
  })

  test('lists sessions', async () => {
    wrap()
    expect(screen.getByRole('heading', { name: 'Sessions' })).toBeTruthy()
    await screen.findByText('alpha')
    const a = row('alpha')
    for (const t of ['alpha', 'Default', 'working', '2/3', '2h 30m left']) expect(within(a).getByText(t)).toBeTruthy()
    expect(a.querySelector('time')?.getAttribute('datetime')).toBe('2026-01-01T10:00:00Z')
    const b = row('beta')
    expect(within(b).getByText('never')).toBeTruthy()
    expect(within(b).getByText('none')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New session' })).toBeTruthy()
    expect(screen.queryByText('No sessions yet')).toBeNull()
    cleanup()
    api.listSessions.mockResolvedValue([])
    wrap()
    expect(await screen.findByText('No sessions yet')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New session' })).toBeTruthy()
  })

  test.each([['soft', 'Soft limit'], ['hard', 'Hard limit'], ['ok', null]])('usage_state %s shows chip %s', async (state, chip) => {
    api.listSessions.mockResolvedValue([{ ...session('c1', 'alpha', null), usage_state: state }])
    wrap()
    await screen.findByText('alpha')
    for (const text of ['Soft limit', 'Hard limit']) {
      if (text === chip) expect(within(row('alpha')).getByText(text)).toBeTruthy()
      else expect(within(row('alpha')).queryByText(text)).toBeNull()
    }
  })

  test('list error shows no empty state', async () => {
    api.listSessions.mockRejectedValue(new Error('boom'))
    wrap()
    expect((await screen.findByRole('alert')).textContent).toContain('boom')
    expect(screen.queryByText('No sessions yet')).toBeNull()
  })

  test('actions', async () => {
    const user = userEvent.setup()
    const { onOpen } = wrap()
    await screen.findByText('alpha')
    await user.click(within(row('alpha')).getByRole('button', { name: 'Open alpha' }))
    expect(onOpen).toHaveBeenCalledWith('c1')

    await user.click(screen.getByRole('button', { name: 'New session' }))
    expect(screen.getByRole('dialog', { name: 'New session stub' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(api.listSessions).toHaveBeenCalledTimes(2))

    await user.click(within(row('alpha')).getByRole('button', { name: 'Discard alpha' }))
    await user.type(await screen.findByLabelText('Type the slug to confirm'), 'alpha')
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith('c1'))
    await waitFor(() => expect(api.listSessions).toHaveBeenCalledTimes(3))
  })

  test('rows show label chips and the label filter reloads with label params', async () => {
    api.listSessions.mockResolvedValue([{ ...LIST[0], labels: ['mine'] }, LIST[1]])
    wrap()
    await screen.findByText('alpha')
    expect(within(row('alpha')).getByText('mine')).toBeTruthy()
    expect(api.listSessions).toHaveBeenLastCalledWith([], null)
    await userEvent.type(screen.getByRole('combobox', { name: 'Filter by label' }), 'Mine{Enter}')
    await waitFor(() => expect(api.listSessions).toHaveBeenLastCalledWith(['mine'], null))
  })

  test('on phones: one card per session with state and one actions menu', async () => {
    setViewport(375, { coarse: true })
    const user = userEvent.setup()
    const { onOpen } = wrap()
    const card = await screen.findByRole('article', { name: 'Session alpha' })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    const c = within(card)
    for (const label of ['Preset', 'Project', 'State', 'Ready', 'Created', 'Closes', 'Labels']) expect(c.getByText(label, { selector: 'dt' })).toBeTruthy()
    expect(c.getByText('working')).toBeTruthy()
    expect(c.getByText('Labels', { selector: 'dt' }).nextElementSibling!.textContent).toBe('-')
    expect(card.querySelector('time')).toBeTruthy()
    await user.click(c.getByRole('button', { name: 'Actions for Session alpha' }))
    expect(screen.getByRole('menuitem', { name: 'Move alpha to project' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Discard alpha' })).toBeTruthy()
    await user.click(screen.getByRole('menuitem', { name: 'Open alpha' }))
    expect(onOpen).toHaveBeenCalledWith('c1')
  })

  test('on wide screens: a sessions table with inline actions', async () => {
    wrap()
    const table = await screen.findByRole('table', { name: 'Sessions' })
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Session', 'Preset', 'Project', 'State', 'Ready', 'Created', 'Closes', 'Labels', ''])
    expect(within(table).getByRole('button', { name: 'Open alpha' })).toBeTruthy()
    expect(screen.queryByRole('article')).toBeNull()
  })
})
