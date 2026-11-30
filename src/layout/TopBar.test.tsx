// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SessionView } from '../api/client'
import type { SessionEntry } from '../ribbon/useSessions'
import { theme } from '../theme'
import { ProjectProvider } from '../projects/ProjectContext'
import { emittedCssFor } from '../test/emittedCss'
import { setViewport } from '../test/viewport'
import { TopBar } from './TopBar'

const api = vi.hoisted(() => ({ setSessionLabels: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...api }))
const projects = vi.hoisted(() => ({ listProjects: vi.fn() }))
vi.mock('../projects/api', () => projects)
const proposals = vi.hoisted(() => ({ listProposals: vi.fn() }))
vi.mock('../proposals/api', () => proposals)

const usage = vi.hoisted(() => ({ getCurrent: vi.fn(), usageEnabled: vi.fn() }))
vi.mock('../usage/api', () => usage)

beforeEach(() => {
  usage.usageEnabled.mockReturnValue(true)
  usage.getCurrent.mockResolvedValue({ windows: { five_hour: { percent: 37, resets_at: '2026-11-02T12:00:00Z' }, seven_day: { percent: 61, resets_at: '2026-11-02T12:00:00Z' } } })
  setViewport(1440)
  localStorage.clear()
  projects.listProjects.mockReset()
  projects.listProjects.mockResolvedValue([])
  proposals.listProposals.mockReset()
  proposals.listProposals.mockResolvedValue([])
})
afterEach(cleanup)

const session = (id: string, slug: string, state: SessionView['summary']['state'], pct: number | null): SessionEntry => ({
  session: { created_at: '2026-01-01T00:00:00Z', desired: 'active', generation: 1, id, observed_generation: 1, slug, spec: {} as SessionView['spec'], status: {}, summary: { auto_compact_pct: 80, context_pct_max: pct, failed: 0, queued: 0, ready: 1, replicas: 1, state } } as SessionView,
  agents: {},
})
const SESSIONS = [session('c1', 'alpha', 'working', 40), session('c2', 'bravo', 'waiting', 90)]

function setup(over: Partial<Parameters<typeof TopBar>[0]> = {}, path = '/') {
  const props = { sessions: SESSIONS, selectedId: 'c2', onSelect: vi.fn(), onDiscard: vi.fn(), onDismiss: vi.fn(), onInitScripts: vi.fn(), onPermissions: vi.fn(), onRestart: vi.fn(), onSessionUpdated: vi.fn(), settingsCategories: [], onOpenProposals: vi.fn(), attention: new Map(), onOpenDecisions: vi.fn(), ...over }
  render(<MemoryRouter initialEntries={[path]}><ProjectProvider><ThemeProvider theme={theme}><TopBar {...props} /></ThemeProvider></ProjectProvider></MemoryRouter>)
  return props
}

describe('TopBar', () => {
  test('project select offers all projects and active projects only', async () => {
    const p = (slug: string, archived: boolean) => ({ slug, name: slug, description: '', archived, created_at: '', updated_at: '', presets: null, sessions: null })
    projects.listProjects.mockResolvedValue([p('default', false), p('old', true), p('web', false)])
    setup()
    const select = screen.getByRole('combobox', { name: 'Project' })
    expect(select.textContent).toBe('All projects')
    await waitFor(() => expect(projects.listProjects).toHaveBeenCalled())
    await userEvent.click(select)
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['All projects', 'default', 'web'])
    await userEvent.click(options[2])
    expect(localStorage.getItem('orch:project')).toBe('"web"')
    expect(screen.getByRole('combobox', { name: 'Project' }).textContent).toBe('web')
  })

  test('tabs_one_per_session_in_slug_order', () => {
    const { onSelect } = setup()
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['alpha1/140%', 'bravo1/190%'])
    expect(tabs[0].getAttribute('aria-selected')).toBe('false')
    expect(tabs[1].getAttribute('aria-selected')).toBe('true')
    expect(within(tabs[0]).getByRole('img', { name: 'state working' })).toBeTruthy()
    expect(within(tabs[1]).getByRole('img', { name: 'state idle' })).toBeTruthy()
    expect(within(tabs[0]).getByLabelText('context 40%')).toBeTruthy()
    expect(within(tabs[1]).getByLabelText('context 90%')).toBeTruthy()
    expect(within(tabs[0]).getByTestId('context-gauge-tick')).toBeTruthy()
    fireEvent.click(tabs[0])
    expect(onSelect).toHaveBeenCalledWith('c1')
  })

  test('tab shows hook failed mark and ready count', () => {
    const failed = session('c3', 'charlie', 'error', null)
    failed.session = { ...failed.session, status: { discard_hook_failed: true }, summary: { ...failed.session.summary, ready: 2, replicas: 3 } } as SessionView
    setup({ sessions: [...SESSIONS, failed] })
    const tabs = screen.getAllByRole('tab')
    expect(within(tabs[2]).getByText('2/3')).toBeTruthy()
    expect(within(tabs[2]).getByLabelText('discard hook failed')).toBeTruthy()
    expect(within(tabs[0]).queryByLabelText('discard hook failed')).toBeNull()
    expect(within(tabs[0]).getByText('1/1')).toBeTruthy()
  })

  test('tab_shows_preset_name', () => {
    const named = session('c3', 'charlie', 'working', 10)
    named.session = { ...named.session, preset_id: 'p1', preset_name: 'Big box' } as SessionView
    setup({ sessions: [...SESSIONS, named] })
    const tabs = screen.getAllByRole('tab')
    expect(within(tabs[2]).getByText('Big box')).toBeTruthy()
    expect(tabs[2].textContent).toContain('charlie')
    expect(tabs[0].textContent).toBe('alpha1/140%')
    expect(tabs[1].textContent).toBe('bravo1/190%')
  })

  test('tab_actions_offer_init_scripts_then_discard', () => {
    const { onDiscard } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Init scripts', 'Permissions', 'Tasks', 'Restart', 'Discard'])
    expect(screen.queryByText('Edit')).toBeNull()
    fireEvent.click(items[4])
    expect(onDiscard).toHaveBeenCalledWith(SESSIONS[0].session)
  })

  test('bubble shows the open decision count and opens the preview without selecting the tab', () => {
    const { onSelect, onOpenDecisions } = setup({ attention: new Map([['c1', { decisions: 2, tasks: [], prompt: false }]]) })
    const tab = screen.getAllByRole('tab')[0]
    const bubble = within(tab).getByRole('button', { name: '2 open decisions for alpha' })
    expect(bubble.textContent).toBe('2')
    fireEvent.click(bubble)
    expect(onOpenDecisions).toHaveBeenCalledWith(SESSIONS[0].session)
    expect(onSelect).not.toHaveBeenCalled()
  })

  test('prompt-only bubble selects the session', () => {
    const { onSelect, onOpenDecisions } = setup({ attention: new Map([['c1', { decisions: 0, tasks: [], prompt: true }]]) })
    const bubble = within(screen.getAllByRole('tab')[0]).getByRole('button', { name: 'alpha is waiting for input' })
    expect(bubble.textContent).toBe('!')
    fireEvent.click(bubble)
    expect(onSelect).toHaveBeenCalledWith('c1')
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onOpenDecisions).not.toHaveBeenCalled()
  })

  test('decisions menu item opens the preview', () => {
    const { onOpenDecisions } = setup({ attention: new Map([['c1', { decisions: 2, tasks: [], prompt: true }]]) })
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Init scripts', 'Permissions', 'Tasks', 'Decisions (2)', 'Restart', 'Discard'])
    fireEvent.click(items[3])
    expect(onOpenDecisions).toHaveBeenCalledWith(SESSIONS[0].session)
  })

  test('no bubble and no decisions item without attention', () => {
    setup({ attention: new Map([['c1', { decisions: 0, tasks: [], prompt: true }]]) })
    expect(within(screen.getAllByRole('tab')[1]).queryByRole('button', { name: /open decisions|waiting for input/ })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[1])
    expect(screen.queryByRole('menuitem', { name: /Decisions/ })).toBeNull()
  })

  test('bubble has an accessible name with count and slug', () => {
    setup({ attention: new Map([['c2', { decisions: 1, tasks: [], prompt: false }]]) })
    expect(within(screen.getAllByRole('tab')[1]).getByRole('button', { name: '1 open decision for bravo' })).toBeTruthy()
  })

  test('session header links to tasks filtered by session', () => {
    setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    const link = screen.getByRole('menuitem', { name: 'Tasks' })
    expect(link.getAttribute('href')).toBe('/tasks?session=c1')
  })

  test('session Tasks link keeps ?project=', () => {
    setup({}, '/sessions?project=alpha')
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    expect(screen.getByRole('menuitem', { name: 'Tasks' }).getAttribute('href')).toBe('/tasks?session=c1&project=alpha')
  })

  test('restart menu item calls onRestart', () => {
    const { onRestart } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restart' }))
    expect(onRestart).toHaveBeenCalledWith(SESSIONS[0].session)
  })

  test('restart item is disabled while the session is deleting', () => {
    const deleting = { ...SESSIONS[0], session: { ...SESSIONS[0].session, desired: 'deleting' as const } }
    const { onRestart } = setup({ sessions: [deleting, SESSIONS[1]] })
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    const item = screen.getByRole('menuitem', { name: 'Restart' })
    expect(item.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(item)
    expect(onRestart).not.toHaveBeenCalled()
  })

  test('permissions menu item calls onPermissions', () => {
    const { onPermissions, onInitScripts } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Permissions' }))
    expect(onPermissions).toHaveBeenCalledWith(SESSIONS[0].session)
    expect(onInitScripts).not.toHaveBeenCalled()
  })

  test('init scripts menu item calls onInitScripts', () => {
    const { onInitScripts, onDiscard } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Init scripts' }))
    expect(onInitScripts).toHaveBeenCalledWith(SESSIONS[0].session)
    expect(onDiscard).not.toHaveBeenCalled()
  })

  test('an empty drawer says there are no sessions', () => {
    setup({ sessions: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getByText('No sessions yet')).toBeTruthy()
  })

  test('hamburger_lists_sessions_and_selects', () => {
    const { onSelect } = setup()
    expect(screen.queryByRole('presentation')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const list = screen.getByRole('list', { name: 'Sessions' })
    const items = within(list).getAllByRole('button')
    expect(items.map((i) => i.textContent)).toEqual(['alpha1/1 - ctx 40%', 'bravo1/1 - ctx 90%'])
    expect(items[1].getAttribute('aria-current')).toBe('true')
    expect(items[0].getAttribute('aria-current')).toBeNull()
    fireEvent.click(items[0])
    expect(onSelect).toHaveBeenCalledWith('c1')
  })

  test('hamburger_lists_sessions_in_given_order', () => {
    setup({ sessions: [SESSIONS[1], SESSIONS[0]] })
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const items = within(screen.getByRole('list', { name: 'Sessions' })).getAllByRole('button')
    expect(items.map((i) => i.textContent)).toEqual(['bravo1/1 - ctx 90%', 'alpha1/1 - ctx 40%'])
  })

  test('hamburger_choosing_session_closes_drawer', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(within(screen.getByRole('list', { name: 'Sessions' })).getAllByRole('button')[0])
    await vi.waitFor(() => expect(screen.queryByRole('list', { name: 'Sessions' })).toBeNull())
  })

  test('settings_section_bottom_with_empty_state', () => {
    const onOpen = vi.fn()
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getByText('No settings yet')).toBeTruthy()
    cleanup()
    setup({ settingsCategories: [{ id: 'presets', label: 'Presets', onOpen }] })
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.queryByText('No settings yet')).toBeNull()
    const sessions = screen.getByRole('list', { name: 'Sessions' })
    const settings = screen.getByRole('region', { name: 'Settings' })
    expect(sessions.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(getComputedStyle(settings).marginTop).toBe('auto')
    fireEvent.click(within(settings).getByRole('button', { name: 'Presets' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  test('discarded tab is greyed, has no gauge or actions and offers dismiss', () => {
    const gone = { ...session('c3', 'charlie', 'working', 40), discarded: true as const }
    const { onDismiss } = setup({ sessions: [...SESSIONS, gone] })
    const tab = screen.getAllByRole('tab')[2]
    expect(within(tab).getByRole('img', { name: 'state discarded' })).toBeTruthy()
    expect(within(tab).queryByLabelText('context 40%')).toBeNull()
    expect(within(tab).queryByRole('button', { name: 'Session actions' })).toBeNull()
    fireEvent.click(within(tab).getByRole('button', { name: 'Dismiss charlie' }))
    expect(onDismiss).toHaveBeenCalledWith('c3')
  })

  test('a preparing tab shows an indeterminate progress bar', () => {
    const prep = session('c3', 'charlie', 'booting', null)
    prep.session.status = { phase: 'pending', message: 'init running', init: { state: 'running' } }
    setup({ sessions: [prep] })
    expect(within(screen.getByRole('tab')).getByRole('progressbar', { name: 'Preparing charlie' })).toBeTruthy()
  })

  test('session header shows labels and edits them via PATCH', async () => {
    const labelled = session('c3', 'charlie', 'working', 10)
    labelled.session = { ...labelled.session, labels: ['mine', 'ops'] } as SessionView
    const updated = { ...labelled.session, labels: ['mine', 'ops', 'new-one'] } as SessionView
    api.setSessionLabels.mockResolvedValue(updated)
    const { onSessionUpdated } = setup({ sessions: [...SESSIONS, labelled], selectedId: 'c3' })
    const header = screen.getByRole('banner')
    expect(within(header).getByText('mine')).toBeTruthy()
    expect(within(header).getByText('ops')).toBeTruthy()
    await userEvent.type(within(header).getByRole('combobox', { name: 'Session labels' }), ' New-One {Enter}')
    expect(api.setSessionLabels).toHaveBeenCalledWith('c3', ['mine', 'ops', 'new-one'])
    await waitFor(() => expect(onSessionUpdated).toHaveBeenCalledWith(updated))
  })

  test('invalid label is rejected before the request', async () => {
    setup({ selectedId: 'c1' })
    await userEvent.type(screen.getByRole('combobox', { name: 'Session labels' }), 'bad label!{Enter}')
    expect(api.setSessionLabels).not.toHaveBeenCalled()
    expect(screen.getByText(/Invalid label "bad label!"/)).toBeTruthy()
  })

  test('a failed label save shows the error and keeps the labels', async () => {
    api.setSessionLabels.mockRejectedValue(new Error('boom'))
    const { onSessionUpdated } = setup({ selectedId: 'c1' })
    await userEvent.type(screen.getByRole('combobox', { name: 'Session labels' }), 'x{Enter}')
    expect(await screen.findByText('boom')).toBeTruthy()
    expect(onSessionUpdated).not.toHaveBeenCalled()
  })

  test('proposals chip counts open and stale, opens the view, and is hidden at zero', async () => {
    proposals.listProposals.mockResolvedValue([{ id: 1, revision: 1, status: 'open' }, { id: 2, revision: 1, status: 'stale' }, { id: 3, revision: 1, status: 'rework' }])
    const onOpenProposals = vi.fn()
    setup({ onOpenProposals })
    const chip = await screen.findByRole('button', { name: 'Proposals, 2 waiting' })
    await waitFor(() => expect(onOpenProposals).toHaveBeenCalledTimes(1))
    expect(onOpenProposals.mock.calls[0][0].id).toBe(1)
    fireEvent.click(chip)
    expect(onOpenProposals).toHaveBeenLastCalledWith()
  })

  test('proposals chip is hidden when nothing waits', async () => {
    setup()
    await waitFor(() => expect(proposals.listProposals).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /Proposals/ })).toBeNull()
  })
})

describe('TopBar on a desktop with a mouse', () => {
  test('keeps session tabs and text buttons', async () => {
    proposals.listProposals.mockResolvedValue([{ id: 1, revision: 1, status: 'open' }, { id: 2, revision: 1, status: 'open' }])
    setup()
    expect(screen.getByRole('tablist', { name: 'Sessions' })).toBeTruthy()
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    expect(await screen.findByRole('progressbar', { name: 'Weekly plan usage 61%' })).toBeTruthy()
    expect((await screen.findByRole('button', { name: 'Proposals, 2 waiting' })).textContent).toContain('Proposals')
    expect(screen.queryByRole('button', { name: /Switch session/ })).toBeNull()
  })
})

describe.each([
  ['portrait', 375, 800],
  ['landscape', 844, 390],
])('TopBar on a phone (%s)', (_name, width, height) => {
  beforeEach(() => setViewport(width, { coarse: true, height }))

  test('replaces the tabs with a current-session button that opens the sessions drawer', () => {
    setup()
    expect(screen.queryByRole('tablist', { name: 'Sessions' })).toBeNull()
    const current = screen.getByRole('button', { name: /Switch session, current bravo/ })
    expect(current.textContent).toContain('bravo')
    fireEvent.click(current)
    const list = screen.getByRole('list', { name: 'Sessions' })
    expect(within(list).getByText('alpha')).toBeTruthy()
    expect(within(list).getByText('bravo')).toBeTruthy()
  })

  test('without a selection the button asks to choose a session', () => {
    setup({ selectedId: null })
    expect(screen.getByRole('button', { name: 'Choose session' })).toBeTruthy()
  })

  test('Proposals is an icon button and the plan gauges replace New session', async () => {
    proposals.listProposals.mockResolvedValue([{ id: 1, revision: 1, status: 'open' }, { id: 2, revision: 1, status: 'open' }])
    setup()
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    expect(await screen.findByRole('progressbar', { name: '5-hour plan usage 37%' })).toBeTruthy()
    const chip = await screen.findByRole('button', { name: 'Proposals, 2 waiting' })
    expect(chip.textContent).not.toContain('Proposals')
    expect(chip.textContent).toContain('2')
  })

  test('the current session keeps its actions and attention bubble; the drawer selects', () => {
    const { onSelect, onDiscard } = setup({ attention: new Map([['c2', { decisions: 1, tasks: [], prompt: false }]]) })
    expect(screen.getByRole('button', { name: '1 open decision for bravo' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Session actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Discard' }))
    expect(onDiscard).toHaveBeenCalledWith(SESSIONS[1].session)
    fireEvent.click(screen.getByRole('button', { name: /Switch session/ }))
    fireEvent.click(within(screen.getByRole('list', { name: 'Sessions' })).getAllByRole('button')[0])
    expect(onSelect).toHaveBeenCalledWith('c1')
  })
})

describe('TopBar at 375px with everything shown', () => {
  beforeEach(() => setViewport(375, { coarse: true }))

  test('a long slug, a long project name, Proposals and a bubble leave the session button a usable width', async () => {
    const slug = 'platform-observability-migration-rollout'
    const name = 'Platform infrastructure and observability'
    projects.listProjects.mockResolvedValue([{ slug: 'platform', name, description: '', archived: false, created_at: '', updated_at: '', presets: null, sessions: null }])
    localStorage.setItem('orch:project', JSON.stringify('platform'))
    proposals.listProposals.mockResolvedValue([{ id: 1, revision: 1, status: 'open' }, { id: 2, revision: 1, status: 'open' }])
    setup({ sessions: [session('c2', slug, 'waiting', 90)], attention: new Map([['c2', { decisions: 3, tasks: [], prompt: false }]]) })
    await screen.findByRole('button', { name: 'Proposals, 2 waiting' })
    expect(screen.getByRole('button', { name: `3 open decisions for ${slug}` })).toBeTruthy()
    // The project selector leaves the header row: the five 44px icon buttons and their gaps fit 375px with a 96px session button.
    expect(within(screen.getByRole('banner')).queryByRole('combobox', { name: 'Project' })).toBeNull()
    const current = screen.getByRole('button', { name: `Switch session, current ${slug}` })
    expect(emittedCssFor(current)).toContain('min-width:96px')
    const label = within(current).getByText(slug)
    expect(emittedCssFor(label)).toContain('text-overflow:ellipsis')
    fireEvent.click(current)
    const drawerSelect = await screen.findByRole('combobox', { name: 'Project' })
    await waitFor(() => expect(drawerSelect.textContent).toBe(name))
  })
})

test('the header clears the notch and the side insets', () => {
  setup()
  const css = emittedCssFor(screen.getByRole('banner'))
  for (const side of ['top', 'left', 'right']) expect(css).toContain(`env(safe-area-inset-${side})`)
})
