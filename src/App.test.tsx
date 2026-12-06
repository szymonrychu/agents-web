// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { AgentView, SessionView, Meta, PresetView } from './api/client'
import type { StreamOptions } from './api/stream'
import App from './App'
import { BACKEND_MENUS } from './backends/registry'
import { loadConfig, resetConfig } from './config/backends'
import { emittedCssFor } from './test/emittedCss'
import { theme } from './theme'
import { proposal } from './proposals/proposalFixture'
import { HOOK_EVENTS_FIXTURE } from './hooks/testEvents'
import { spec } from './specs/testUtils'
import { decision, task } from './tasks/testUtils'
import { setViewport } from './test/viewport'

const api = vi.hoisted(() => ({ listSessions: vi.fn(), listAgents: vi.fn(), getMeta: vi.fn(), listPresets: vi.fn(), createSession: vi.fn(), deleteSession: vi.fn(), restartSession: vi.fn() }))
const proposals = vi.hoisted(() => ({ listProposals: vi.fn(), getProposal: vi.fn(), reviewProposal: vi.fn() }))
const stream = vi.hoisted(() => ({ artifactOpts: null as null | StreamOptions, opts: null as null | StreamOptions, taskOpts: null as null | StreamOptions, taskHandlers: [] as StreamOptions[], close: vi.fn() }))
const tasksApi = vi.hoisted(() => ({ listTasks: vi.fn(), answerDecision: vi.fn() }))
const specsApi = vi.hoisted(() => ({ getSpec: vi.fn(), listSteps: vi.fn(), listSpecs: vi.fn<(q?: unknown) => Promise<unknown>>(async () => ({ items: [], next_cursor: null })) }))
const canvasApi = vi.hoisted(() => ({ listArtifacts: vi.fn() }))

vi.mock('./api/client', async (orig) => ({ ...(await orig<typeof import('./api/client')>()), ...api, statusStreamUrl: () => '/api/v1/stream' }))
vi.mock('./proposals/api', () => proposals)
vi.mock('./tasks/api', async (orig) => ({ ...(await orig<typeof import('./tasks/api')>()), ...tasksApi }))
vi.mock('./specs/api', async (orig) => ({ ...(await orig<typeof import('./specs/api')>()), ...specsApi }))
vi.mock('./canvas/api', async (orig) => ({ ...(await orig<typeof import('./canvas/api')>()), ...canvasApi }))
vi.mock('./api/stream', async (orig) => ({
  ...(await orig<typeof import('./api/stream')>()),
  openStream: (_url: string, opts: StreamOptions) => {
    // The chat view opens its own stream; keep the session status stream.
    if (opts.eventNames?.includes('session_status')) stream.opts = opts
    if (opts.eventNames?.includes('artifact')) stream.artifactOpts = opts
    if (opts.eventNames?.includes('task_changed')) {
      // several views listen (attention, session tabs): an event reaches all of them
      stream.taskHandlers.push(opts)
      stream.taskOpts = { ...opts, onEvent: (data, meta) => stream.taskHandlers.forEach((h) => h.onEvent(data, meta)) }
    }
    return { close: stream.close }
  },
}))

/** jsdom has no layout: MUI needs observers. */
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const summary = (o: Partial<SessionView['summary']> = {}): SessionView['summary'] => ({
  auto_compact_pct: 80, context_pct_max: 40, attention_agents: 0, auth_failed_agents: 0, bootstrap_failed_agents: 0, bootstrap_failures: [], start_state: 'ready', permission_unavailable_agents: 0, failed: 0, oldest_queued_at: null, queued: 0, ready: 2, ready_with_session: 2, replicas: 3, state: 'working', ...o,
})
const session = (id: string, slug: string, s: Partial<SessionView['summary']> = {}): SessionView =>
  ({ backup: { entries: [], workdir: false, transcripts: false, reason: 'no_session_cache', last_transcripts_backup: null }, created_at: '2026-01-01T00:00:00Z', desired: 'active', generation: 1, id, observed_generation: 1, project: 'proj', slug, spec: {} as SessionView['spec'], status: {}, summary: summary(s) }) as unknown as SessionView
const agent = (id: string, ordinal: number): AgentView => ({
  context: { used_percentage: 25, used_tokens: 1, window_tokens: 4 }, current_turn_id: null, free_since: null, gone: false, id, ordinal, leader: false, context_pct: null, peers: 0, pod_name: `alpha-${ordinal}`, ready: true, state: 'busy', attention: null, bootstrap: null, bootstrap_failure: null,
})
const meta = (): Meta => ({
  agent_image: 'img', agent_images: ['img'], credential: { expires_at: null, phase: 'unknown', refuse_hours: 24, warn_days: 7 }, cache: { available: false, max_bytes: 0 }, kube_cluster_access: { available: false }, kube_namespace_access: { available: false, namespaces: [], tiers: [] }, docker: { available: false, max_cpu: '8', max_memory: '16Gi', max_storage: '100Gi', storage: '30Gi' }, permission_modes: [{ value: 'bypassPermissions', label: 'Allow all' }, { value: 'auto', label: 'Auto' }], caps: { max_sessions: 8, max_pvc_size: '100Gi', max_replicas: 16, volume_default_size: '10Gi', volume_max_per_preset: 4, volume_max_size: '500Gi', volume_storage_class: 'rook-ceph-rwx' },
  defaults: {
    any_mcp_config: { plugins: ['x'] }, auto_compact_pct: 80, discard_hook: 'none', effort: 'high', max_attempts: 5, model: 'opus', pvc_size: '10Gi', replicas: 1,
    resources: { limits: { cpu: '4', memory: '8Gi' }, requests: { cpu: '500m', memory: '1Gi' } }, storage_class: 'rook-ceph-rwx', workdir: 'workdir',
  },
  discard_hook: 'none', hook_events: HOOK_EVENTS_FIXTURE, mindmap: false, usage: { configured: false, quota_default_pct: 100 }, inactivity: { reminder_seconds: 0, close_seconds: 0, handoff_seconds: 300 }, models: ['opus', 'sonnet', 'haiku'], efforts: ['low', 'medium', 'high', 'max'],
}) as Meta

const preset = (id: string, name: string, is_default = false): PresetView => ({ created_at: '2026-01-01T00:00:00Z', extra_projects: [], id, is_default, labels: [], name, privileged: [], project: 'default', spec: {}, superleader_manageable: false, updated_at: '2026-01-01T00:00:00Z', vault_reattach: [] })
const PRESETS = [preset('p-default', 'Default', true), preset('p-big', 'Big box')]

function emit(type: string, data: unknown) {
  act(() => stream.opts!.onEvent(data, { type, id: '1' }))
}

function mount(path = '/') {
  return render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

/** Mounts App under a memory router the test can read and drive (Back, Forward). */
function mountRouter(path: string) {
  const router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] })
  render(
    <ThemeProvider theme={theme}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
  return router
}
const where = (router: ReturnType<typeof mountRouter>) => router.state.location.pathname + router.state.location.search

/** The session tabs of the top bar (not the Chat/Progress strip). */
const tabs = () => within(screen.getByRole('tablist', { name: 'Sessions' })).getAllByRole('tab')
const views = () => within(screen.getByRole('tablist', { name: 'Session views' })).getAllByRole('tab').map((t) => t.textContent)
const selectedTab = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true')

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoopObserver)
  localStorage.clear()
  setViewport(1400)
  stream.opts = null
  stream.artifactOpts = null
  stream.taskOpts = null
  stream.taskHandlers = []
  api.listSessions.mockResolvedValue([session('c2', 'beta', { state: 'waiting', ready: 1, replicas: 1, context_pct_max: 10 }), session('c1', 'alpha')])
  api.listAgents.mockImplementation(async (id: string) => (id === 'c1' ? [agent('a0', 0), agent('a1', 1)] : []))
  api.getMeta.mockResolvedValue(meta())
  api.listPresets.mockResolvedValue(PRESETS)
  proposals.listProposals.mockResolvedValue([])
  canvasApi.listArtifacts.mockResolvedValue([])
  // the review dialog fetches the full view of the proposal it shows
  proposals.getProposal.mockImplementation(async (id: number) => ((await proposals.listProposals('active')) as { id: number }[]).find((p) => p.id === id))
})
afterEach(() => {
  cleanup()
  resetConfig()
  delete BACKEND_MENUS.second
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('App', () => {
  test('the main area clears the side and bottom insets', async () => {
    mount()
    const css = emittedCssFor(await screen.findByRole('main'))
    for (const side of ['left', 'right', 'bottom']) expect(css).toContain(`env(safe-area-inset-${side})`)
  })

  test('the shell follows #root instead of pinning 100dvh', async () => {
    mount()
    const shell = (await screen.findByRole('main')).parentElement!
    const css = emittedCssFor(shell)
    expect(css).toContain('flex-grow:1')
    expect(css).toContain('min-height:0')
    expect(css).not.toContain('100dvh')
  })

  test('proposals_auto_open_shows_the_dialog_and_the_chip_reopens_it', async () => {
    proposals.listProposals.mockImplementation(async (status: string) => (status === 'active' ? [proposal()] : []))
    mount()
    expect(await screen.findByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(await screen.findByRole('button', { name: /Proposals, 1 waiting/ }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'preset worker' })).toBeTruthy()
  })

  test('proposals_chip_opens_the_page_when_several_wait', async () => {
    proposals.listProposals.mockImplementation(async (status: string) => (status === 'active' ? [proposal({ status: 'stale', stale: true }), proposal({ id: 9, status: 'stale', stale: true })] : []))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /Proposals, 2 waiting/ }))
    expect(await screen.findByRole('heading', { name: 'Proposals' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('a fresh proposal never replaces an open review; it opens after the review closes', async () => {
    let active = [proposal()]
    // every poll is a fresh response, as from the server
    proposals.listProposals.mockImplementation(async (status: string) => (status === 'active' ? [...active] : []))
    mount()
    const dialog = await screen.findByRole('dialog')
    const model = within(dialog).getByText('model').closest('[data-testid="item-card"]') as HTMLElement
    fireEvent.click(within(model).getByRole('button', { name: 'Approve' }))
    active = [proposal(), proposal({ id: 9, target_name: 'other' })]
    const polls = proposals.listProposals.mock.calls.length
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => expect(proposals.listProposals.mock.calls.length).toBeGreaterThan(polls))
    await act(async () => {})
    expect(screen.getByRole('heading', { name: 'preset worker' })).toBeTruthy()
    expect(within(model).getByRole('button', { name: 'Approve' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(await screen.findByRole('heading', { name: 'preset other' })).toBeTruthy()
  })

  test('a submitted review refreshes the proposals chip at once', async () => {
    let active = [proposal()]
    proposals.listProposals.mockImplementation(async (status: string) => (status === 'active' ? active : []))
    proposals.reviewProposal.mockImplementation(async () => {
      active = []
      return proposal({ status: 'applied' })
    })
    mount()
    await screen.findByRole('dialog')
    // the modal dialog hides the top bar from the accessibility tree
    expect(screen.getByRole('button', { name: /Proposals, 1 waiting/, hidden: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Approve all' }))
    fireEvent.click(screen.getByRole('button', { name: 'Submit review' }))
    expect(await screen.findByText(/Review submitted/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('button', { name: /Proposals, \d+ waiting/, hidden: true })).toBeNull())
  })

  test('last_talked_superleader_tab_is_first', async () => {
    const zulu = { ...session('c3', 'zulu'), spec: { session_messaging: true }, last_user_message_at: '2026-05-01T10:00:00Z' } as SessionView
    api.listSessions.mockResolvedValue([session('c2', 'beta'), session('c1', 'alpha'), zulu])
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(3))
    expect(tabs().map((t) => /^(zulu|alpha|beta)/.exec(t.textContent ?? '')?.[1])).toEqual(['zulu', 'alpha', 'beta'])
  })

  test('default_selection_does_not_jump_when_pins_change', async () => {
    const gamma = { ...session('c3', 'gamma'), spec: { session_messaging: true } } as SessionView
    api.listSessions.mockResolvedValue([session('c2', 'beta'), session('c1', 'alpha'), gamma])
    mount('/sessions/alpha')
    await waitFor(() => expect(tabs()).toHaveLength(3))
    expect(selectedTab()?.textContent).toContain('alpha')
    emit('session_status', { session: { ...gamma, last_user_message_at: '2026-05-01T10:00:00Z' } })
    await waitFor(() => expect(tabs()[0].textContent).toContain('gamma'))
    expect(tabs().map((t) => /^(gamma|alpha|beta)/.exec(t.textContent ?? '')?.[1])).toEqual(['gamma', 'alpha', 'beta'])
    expect(selectedTab()?.textContent).toContain('alpha')
  })

  test('pin_moves_when_the_pinned_superleader_is_discarded', async () => {
    const lead = (id: string, slug: string, at: string) => ({ ...session(id, slug), spec: { session_messaging: true }, last_user_message_at: at }) as SessionView
    api.listSessions.mockResolvedValue([lead('c1', 'alpha', '2026-05-01T10:00:00Z'), lead('c2', 'beta', '2026-05-02T10:00:00Z'), session('c3', 'gamma')])
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(3))
    const names = () => tabs().map((t) => /^(alpha|beta|gamma)/.exec(t.textContent ?? '')?.[1])
    expect(names()).toEqual(['beta', 'alpha', 'gamma'])
    emit('session_removed', { session_id: 'c2' })
    await waitFor(() => expect(names()).toEqual(['alpha', 'beta', 'gamma']))
  })

  describe('attention pin', () => {
    const zulu = () => ({ ...session('c9', 'zulu'), spec: { session_messaging: true }, last_user_message_at: '2026-05-01T10:00:00Z' }) as SessionView
    const waiting = () => {
      const t = task({ key: 'T-7', title: 'Pick a db', decisions: [decision({ id: 7, asking_session: 'c2', asking_slug: 'beta', question: 'Which db?' })] })
      return { items: [t], next_cursor: null }
    }
    const names = () => tabs().map((t) => /^(zulu|alpha|beta|gamma)/.exec(t.textContent ?? '')?.[1])
    beforeEach(async () => {
      Element.prototype.scrollIntoView = vi.fn()
      await loadConfig(async () => new Response(JSON.stringify({ backends: [{ id: 'orchestrator', label: 'O', basePath: '/api/v1' }, { id: 'taskboard', label: 'T', basePath: '/tb/api/v1' }] })))
      api.listSessions.mockResolvedValue([session('c2', 'beta'), session('c1', 'alpha'), session('c3', 'gamma'), zulu()])
      tasksApi.listTasks.mockResolvedValue(waiting())
    })

    test('attention_session_pinned_after_last_talked_and_restored', async () => {
      mount()
      await waitFor(() => expect(names()).toEqual(['zulu', 'beta', 'alpha', 'gamma']))
      expect(within(tabs()[1]).getByRole('button', { name: '1 open decision for beta' })).toBeTruthy()
      tasksApi.listTasks.mockResolvedValue({ items: [], next_cursor: null })
      act(() => stream.taskOpts!.onEvent({ key: 'T-7' }, { type: 'task_changed', id: '2' }))
      await waitFor(() => expect(names()).toEqual(['zulu', 'alpha', 'beta', 'gamma']))
    })

    test('preview_closes_after_last_answer', async () => {
      tasksApi.answerDecision.mockResolvedValue({})
      mount('/sessions/alpha')
      await waitFor(() => expect(names()).toEqual(['zulu', 'beta', 'alpha', 'gamma']))
      await waitFor(() => expect(selectedTab()).toBeTruthy())
      const selected = selectedTab()?.textContent
      fireEvent.click(within(tabs()[1]).getByRole('button', { name: '1 open decision for beta' }))
      const dialog = await screen.findByRole('dialog', { name: 'Decisions waiting in beta' })
      // the open modal hides the tabs from the accessibility tree
      expect(screen.getAllByRole('tab', { hidden: true }).find((t) => t.getAttribute('aria-selected') === 'true')?.textContent).toBe(selected)
      tasksApi.listTasks.mockResolvedValue({ items: [], next_cursor: null })
      fireEvent.click(within(dialog).getByRole('radio', { name: /SQLite/ }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Submit' }))
      await waitFor(() => expect(tasksApi.answerDecision).toHaveBeenCalledWith('T-7', 7, { choice: 1 }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(names()).toEqual(['zulu', 'alpha', 'beta', 'gamma'])
      expect(selectedTab()?.textContent).toBe(selected)
    })
  })

  test('top_bar_replaces_ribbon', async () => {
    mount('/sessions/alpha')
    await waitFor(() => expect(tabs()).toHaveLength(2))
    expect(tabs().map((t) => t.textContent)).toEqual(['alpha2/340%', 'beta1/110%'])
    expect(within(tabs()[0]).getByRole('img', { name: 'state working' })).toBeTruthy()
    expect(within(tabs()[1]).getByRole('img', { name: 'state idle' })).toBeTruthy()
    expect(within(tabs()[0]).getByTestId('context-gauge-tick')).toBeTruthy()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('heading', { name: 'alpha' })).toBeTruthy()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.queryByTestId('ribbon-aside')).toBeNull()
    expect(screen.queryByTestId('ribbon-drawer')).toBeNull()
    expect(screen.queryByTestId('session-row-alpha')).toBeNull()
  })

  test('only_active_session_workspace_mounted', async () => {
    mount('/sessions/alpha')
    await waitFor(() => expect(tabs()).toHaveLength(2))
    const workspaces = () => screen.queryAllByTestId('workspace').map((w) => w.getAttribute('data-session'))
    expect(workspaces()).toEqual(['c1'])
    const main = screen.getByRole('main')
    expect(within(main).getByRole('heading', { name: 'alpha' })).toBeTruthy()
    fireEvent.click(tabs()[1])
    expect(workspaces()).toEqual(['c2'])
    expect(within(main).queryByRole('heading', { name: 'alpha' })).toBeNull()
    expect(within(main).getByRole('heading', { name: 'beta' })).toBeTruthy()
  })

  test('top_bar_on_phone_layout', async () => {
    setViewport(400)
    mount('/sessions/alpha')
    // On a phone the session tabs give way to one current-session button (S-55 step 6).
    expect(await screen.findByRole('button', { name: 'Switch session, current alpha' })).toBeTruthy()
    expect(screen.queryByRole('tablist', { name: 'Sessions' })).toBeNull()
    expect(views()).toEqual(['Chat'])
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  test('dismissing the open discarded session returns to the list', async () => {
    const router = mountRouter('/sessions/beta')
    await waitFor(() => expect(selectedTab()?.textContent).toContain('beta'))
    emit('session_removed', { session_id: 'c2' })
    // A removed session stays as a discarded tab until it is dismissed.
    await waitFor(() => expect(within(tabs()[1]).getByRole('img', { name: 'state discarded' })).toBeTruthy())
    expect(await screen.findByText('Session beta was discarded')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss beta' }))
    await waitFor(() => expect(tabs()).toHaveLength(1))
    expect(where(router)).toBe('/sessions')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(selectedTab()).toBeUndefined()
  })

  test('empty_state_keeps_new_session_button', async () => {
    api.listSessions.mockResolvedValue([])
    mount()
    expect(await screen.findByText('No sessions yet')).toBeTruthy()
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'New session' })).toBeTruthy()
  })

  test('list_error_is_shown', async () => {
    api.listSessions.mockRejectedValue(new Error('boom'))
    mount('/sessions/alpha')
    expect((await screen.findByRole('alert')).textContent).toContain('boom')
    expect(screen.queryByText('No sessions yet')).toBeNull()
  })

  test('applies_stream_deltas_to_tabs', async () => {
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(2))
    emit('session_status', { session: session('c1', 'alpha', { state: 'waiting', context_pct_max: 77 }) })
    expect(within(tabs()[0]).getByRole('img', { name: 'state idle' })).toBeTruthy()
    expect(within(tabs()[0]).getByLabelText('context 77%')).toBeTruthy()
    emit('session_status', { session: session('c3', 'gamma', { state: 'booting', ready: 0 }) })
    expect(tabs().map((t) => t.textContent?.match(/^[a-z]+/)?.[0])).toEqual(['alpha', 'beta', 'gamma'])
    emit('snapshot', { sessions: [{ session: session('c9', 'omega'), agents: [] }] })
    expect(tabs().map((t) => t.textContent?.match(/^[a-z]+/)?.[0])).toEqual(['omega'])
  })

  test('hamburger_opens_sessions_menu_with_settings', async () => {
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const list = screen.getByRole('list', { name: 'Sessions' })
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(['alpha2/3 - ctx 40%', 'beta1/1 - ctx 10%'])
    expect(within(screen.getByRole('region', { name: 'Settings' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Sessions', 'Presets', 'Proposals', 'Backups', 'Volumes', 'Spec prompt', 'Projects'])
    fireEvent.click(within(list).getAllByRole('button')[1])
    await waitFor(() => expect(selectedTab()?.textContent).toContain('beta'))
  })

  test('second_backend_entry_only_when_configured', async () => {
    BACKEND_MENUS.second = [{ id: 'second', label: 'Second', order: 50, backend: 'second', path: '/settings/second', Page: () => <p>second page</p> }]
    const settings = () => within(screen.getByRole('region', { name: 'Settings' }))
    const first = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(settings().getAllByRole('button').map((b) => b.textContent)).toEqual(['Sessions', 'Presets', 'Proposals', 'Backups', 'Volumes', 'Spec prompt', 'Projects'])
    first.unmount()
    cleanup()
    const backends = [{ id: 'orchestrator', label: 'O', basePath: '/api/v1' }, { id: 'second', label: 'S', basePath: '/second' }]
    await loadConfig((async () => ({ ok: true, json: async () => ({ backends }) })) as unknown as typeof fetch)
    mount()
    const main = screen.getByRole('main')
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(settings().getAllByRole('button').map((b) => b.textContent)).toEqual(['Sessions', 'Presets', 'Proposals', 'Backups', 'Volumes', 'Spec prompt', 'Second', 'Projects'])
    fireEvent.click(settings().getByRole('button', { name: 'Second' }))
    expect(await within(main).findByText('second page')).toBeTruthy()
  })

  test('settings menu clicks push /settings/<section>; Back and Forward walk the sections', async () => {
    BACKEND_MENUS.second = [
      { id: 'second', label: 'Second', order: 50, backend: 'second', path: '/settings/second', Page: () => <p>second page</p> },
      { id: 'third', label: 'Third', order: 51, backend: 'second', path: '/settings/third', Page: () => <p>third page</p> },
    ]
    const backends = [{ id: 'orchestrator', label: 'O', basePath: '/api/v1' }, { id: 'second', label: 'S', basePath: '/second' }]
    await loadConfig((async () => ({ ok: true, json: async () => ({ backends }) })) as unknown as typeof fetch)
    const router = mountRouter('/sessions?project=default')
    const main = screen.getByRole('main')
    for (const label of ['Second', 'Third']) {
      fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }))
      fireEvent.click(within(screen.getByRole('region', { name: 'Settings' })).getByRole('button', { name: label }))
    }
    expect(await within(main).findByText('third page')).toBeTruthy()
    expect(where(router)).toBe('/settings/third?project=default')
    await act(() => router.navigate(-1))
    expect(await within(main).findByText('second page')).toBeTruthy()
    await act(() => router.navigate(-1))
    expect(await within(main).findByRole('heading', { name: 'Sessions' })).toBeTruthy()
    await act(() => router.navigate(1))
    expect(await within(main).findByText('second page')).toBeTruthy()
  })

  test('unregistered_backend_warns_once_across_rerenders', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const backends = [{ id: 'orchestrator', label: 'O', basePath: '/api/v1' }, { id: 'ghost', label: 'G', basePath: '/ghost' }]
    await loadConfig((async () => ({ ok: true, json: async () => ({ backends }) })) as unknown as typeof fetch)
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(2))
    fireEvent.click(tabs()[1])
    emit('snapshot', { sessions: [{ session: session('c9', 'omega'), agents: [] }] })
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('ghost'))).toHaveLength(1)
    warn.mockRestore()
  })

  test('sessions entry', async () => {
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(2))
    const main = screen.getByRole('main')
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(within(screen.getByRole('region', { name: 'Settings' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Sessions', 'Presets', 'Proposals', 'Backups', 'Volumes', 'Spec prompt', 'Projects'])
    fireEvent.click(within(screen.getByRole('region', { name: 'Settings' })).getByRole('button', { name: 'Sessions' }))
    expect(await within(main).findByRole('heading', { name: 'Sessions' })).toBeTruthy()
    // Open selects that session and returns to its workspace.
    fireEvent.click(await within(main).findByRole('button', { name: 'Open beta' }))
    await waitFor(() => expect(within(main).getByRole('heading', { name: 'beta' })).toBeTruthy())
    expect(selectedTab()?.textContent).toContain('beta')
  })

  test('presets_from_settings_menu', async () => {
    mount('/sessions/alpha')
    await waitFor(() => expect(tabs()).toHaveLength(2))
    const main = screen.getByRole('main')
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(within(screen.getByRole('region', { name: 'Settings' })).getByRole('button', { name: 'Presets' }))
    expect(await within(main).findByRole('heading', { name: 'Presets' })).toBeTruthy()
    expect(await within(main).findByText('Big box')).toBeTruthy()
    expect(within(main).queryByTestId('workspace')).toBeNull()
    // The top bar stays visible.
    expect(tabs()).toHaveLength(2)
    fireEvent.click(within(main).getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(within(main).queryByRole('heading', { name: 'Presets' })).toBeNull())
    expect(within(main).getByRole('heading', { name: 'alpha' })).toBeTruthy()
    expect(selectedTab()?.textContent).toContain('alpha')
    // Choosing a session in the menu also leaves the page.
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(within(screen.getByRole('region', { name: 'Settings' })).getByRole('button', { name: 'Presets' }))
    expect(await within(main).findByRole('heading', { name: 'Presets' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(within(screen.getByRole('list', { name: 'Sessions' })).getAllByRole('button')[1])
    await waitFor(() => expect(within(main).queryByRole('heading', { name: 'Presets' })).toBeNull())
    await waitFor(() => expect(within(main).getByRole('heading', { name: 'beta' })).toBeTruthy())
  })

  test('discard_from_top_bar', async () => {
    mount('/sessions/alpha')
    await waitFor(() => expect(tabs()).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Discard' }))
    expect(await screen.findByLabelText('Type the slug to confirm')).toBeTruthy()
  })

  test('labels_menu_item_opens_the_dialog_and_it_closes_when_the_session_disappears', async () => {
    mount('/sessions/alpha')
    await waitFor(() => expect(tabs()).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Labels' }))
    expect(await screen.findByRole('combobox', { name: 'Session labels' })).toBeTruthy()
    emit('session_removed', { session_id: 'c1' })
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Session labels' })).toBeNull())
    emit('session_status', { session: session('c1', 'alpha') })
    await waitFor(() => expect(tabs()).toHaveLength(2))
    expect(screen.queryByRole('combobox', { name: 'Session labels' })).toBeNull()
  })

  test('restart_from_top_bar_confirms_and_posts', async () => {
    api.restartSession.mockResolvedValue({ command_ids: [1] })
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restart' }))
    expect(await screen.findByText(/Restart alpha\?/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
    await waitFor(() => expect(api.restartSession).toHaveBeenCalledWith('c1'))
    await waitFor(() => expect(screen.queryByText(/Restart alpha\?/)).toBeNull())
  })

  test('no_edit_entry_point', async () => {
    mount()
    await waitFor(() => expect(tabs()).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Session actions' })[0])
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Init scripts', 'Permissions', 'Labels', 'Tasks', 'Restart', 'Discard'])
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: /edit/i })).toBeNull()
  })
})

describe('section routes', () => {
  test('a section page renders under the top bar', async () => {
    mount('/tasks/T-5')
    expect(screen.getByTestId('task-route').getAttribute('data-key')).toBe('T-5')
    await waitFor(() => expect(tabs()).toHaveLength(2))
    expect(selectedTab()).toBeUndefined()
  })

  test('/ redirects to the sessions list in place, keeping ?project=', async () => {
    const router = mountRouter('/?project=default')
    expect(await within(screen.getByRole('main')).findByRole('heading', { name: 'Sessions' })).toBeTruthy()
    expect(where(router)).toBe('/sessions?project=default')
    expect(router.state.historyAction).toBe('REPLACE')
  })

  test.each(['/sessions/beta', '/sessions/c2'])('%s opens that session by slug or id', async (path) => {
    mount(path)
    expect(await within(screen.getByRole('main')).findByRole('heading', { name: 'beta' })).toBeTruthy()
    expect(selectedTab()?.textContent).toContain('beta')
  })

  test.each(['/sessions/nope', '/nowhere', '/tasks/x/y', '/settings/nope', '/settings'])('%s renders not found', async (path) => {
    mount(path)
    await waitFor(() => expect(tabs()).toHaveLength(2))
    expect(screen.getByTestId('not-found')).toBeTruthy()
  })

  test('a path opens a live session outside the selected project', async () => {
    api.listSessions.mockResolvedValue([{ ...session('c1', 'alpha'), project: 'other' }, { ...session('c2', 'beta'), project: 'default' }])
    mount('/sessions/alpha?project=default')
    expect(await within(screen.getByRole('main')).findByRole('heading', { name: 'alpha' })).toBeTruthy()
    expect(screen.queryByTestId('not-found')).toBeNull()
  })

  test('a discarded tab opens the discarded view even when its slug now names a live session', async () => {
    const router = mountRouter('/sessions/beta')
    await waitFor(() => expect(selectedTab()?.textContent).toContain('beta'))
    emit('session_removed', { session_id: 'c2' })
    await screen.findByText('Session beta was discarded')
    // the slug is reused by a new live session
    emit('session_status', { session: session('c9', 'beta') })
    await waitFor(() => expect(tabs()).toHaveLength(3))
    fireEvent.click(tabs().find((t) => within(t).queryByRole('img', { name: 'state discarded' }))!)
    await waitFor(() => expect(where(router)).toBe('/sessions/c2'))
    expect(await screen.findByText('Session beta was discarded')).toBeTruthy()
  })

  test('a session path shows the load error, not not found, when the sessions failed to load', async () => {
    api.listSessions.mockRejectedValue(new Error('boom'))
    mount('/sessions/nope')
    expect((await screen.findByRole('alert')).textContent).toContain('boom')
    expect(screen.queryByTestId('not-found')).toBeNull()
  })

  test('selecting sessions pushes history; Back and Forward walk them, keeping ?project=', async () => {
    const router = mountRouter('/sessions/alpha?project=default')
    await waitFor(() => expect(selectedTab()?.textContent).toContain('alpha'))
    fireEvent.click(tabs()[1])
    await waitFor(() => expect(selectedTab()?.textContent).toContain('beta'))
    expect(where(router)).toBe('/sessions/beta?project=default')
    await act(() => router.navigate(-1))
    await waitFor(() => expect(selectedTab()?.textContent).toContain('alpha'))
    await act(() => router.navigate(1))
    await waitFor(() => expect(selectedTab()?.textContent).toContain('beta'))
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'beta' })).toBeTruthy()
  })
})

describe('session tabs', () => {
  const configure = (ids: string[]) =>
    loadConfig(async () => new Response(JSON.stringify({ backends: ids.map((id) => ({ id, label: id, basePath: `/${id}/api/v1` })) })))
  const inProgress = task({ key: 'T-2', status: 'in_progress', spec: 'S-2' })
  const working = () => tasksApi.listTasks.mockResolvedValue({ items: [inProgress], next_cursor: null })
  beforeEach(() => {
    specsApi.getSpec.mockResolvedValue(spec({ key: 'S-2', title: 'Tabs spec' }))
    specsApi.listSteps.mockResolvedValue({ items: [], steps_version: 1 })
    tasksApi.listTasks.mockResolvedValue({ items: [], next_cursor: null })
  })

  test('without the taskboard backend the strip shows only Chat', async () => {
    await configure(['orchestrator'])
    mount('/sessions/alpha')
    await within(screen.getByRole('main')).findByRole('heading', { name: 'alpha' })
    expect(views()).toEqual(['Chat'])
    expect(tasksApi.listTasks).not.toHaveBeenCalled()
  })

  test('Progress is hidden without a spec in progress and present with one', async () => {
    await configure(['orchestrator', 'taskboard'])
    mount('/sessions/alpha')
    await within(screen.getByRole('main')).findByRole('heading', { name: 'alpha' })
    await waitFor(() => expect(tasksApi.listTasks).toHaveBeenCalled())
    expect(views()).toEqual(['Chat'])
    working()
    act(() => stream.taskOpts!.onEvent({ key: 'T-2' }, { type: 'task_changed', id: '2' }))
    await waitFor(() => expect(views()).toEqual(['Chat', 'Progress']))
  })

  test('the path /sessions/<slug>/progress selects Progress of that session', async () => {
    await configure(['orchestrator', 'taskboard'])
    working()
    const router = mountRouter('/sessions/alpha/progress')
    expect(await screen.findByRole('link', { name: /S-2 Tabs spec/ })).toBeTruthy()
    expect(within(screen.getByRole('tablist', { name: 'Session views' })).getByRole('tab', { selected: true }).textContent).toBe('Progress')
    expect(screen.getByTestId('workspace').getAttribute('data-session')).toBe('c1')
    expect(selectedTab()?.textContent).toContain('alpha')
    fireEvent.click(within(screen.getByRole('tablist', { name: 'Session views' })).getByRole('tab', { name: 'Chat' }))
    expect(where(router)).toBe('/sessions/alpha')
  })

  test('an unknown tab segment shows Chat', async () => {
    await configure(['orchestrator', 'taskboard'])
    working()
    mount('/sessions/alpha/nonsense')
    await within(screen.getByRole('main')).findByRole('heading', { name: 'alpha' })
    expect(within(screen.getByRole('tablist', { name: 'Session views' })).getByRole('tab', { selected: true }).textContent).toBe('Chat')
  })

  test('when the spec goes away while Progress is selected the view falls back to Chat', async () => {
    await configure(['orchestrator', 'taskboard'])
    working()
    const router = mountRouter('/sessions/alpha/progress')
    await screen.findByRole('link', { name: /S-2 Tabs spec/ })
    tasksApi.listTasks.mockResolvedValue({ items: [], next_cursor: null })
    act(() => stream.taskOpts!.onEvent({ key: 'T-2' }, { type: 'task_changed', id: '2' }))
    await waitFor(() => expect(where(router)).toBe('/sessions/alpha'))
    expect(views()).toEqual(['Chat'])
  })

  test('the composer draft survives a switch to Progress and back', async () => {
    await configure(['orchestrator', 'taskboard'])
    working()
    mount('/sessions/alpha')
    const draft = await screen.findByPlaceholderText('Message the session')
    fireEvent.change(draft, { target: { value: 'half typed' } })
    const strip = () => within(screen.getByRole('tablist', { name: 'Session views' }))
    fireEvent.click(await strip().findByRole('tab', { name: 'Progress' }))
    await screen.findByRole('link', { name: /S-2 Tabs spec/ })
    fireEvent.click(strip().getByRole('tab', { name: 'Chat' }))
    expect((screen.getByPlaceholderText('Message the session') as HTMLTextAreaElement).value).toBe('half typed')
  })

  test('on a phone the session page shows the same Chat/Progress tab strip', async () => {
    setViewport(400)
    await configure(['orchestrator', 'taskboard'])
    working()
    const router = mountRouter('/sessions/alpha')
    const strip = await screen.findByRole('tablist', { name: 'Session views' })
    await waitFor(() => expect(views()).toEqual(['Chat', 'Progress']))
    expect(screen.getAllByRole('tablist').map((t) => t.getAttribute('aria-label'))).toEqual(['Session views'])
    fireEvent.click(within(strip).getByRole('tab', { name: 'Progress' }))
    await waitFor(() => expect(where(router)).toBe('/sessions/alpha/progress'))
    expect(await screen.findByRole('tabpanel', { name: 'Progress' })).toBeTruthy()
  })
})

describe('session tabs canvas', () => {
  const configure = () =>
    loadConfig(async () => new Response(JSON.stringify({ backends: [{ id: 'orchestrator', label: 'orchestrator', basePath: '/orchestrator/api/v1' }] })))

  test('Canvas is hidden when the list holds only another session\'s artifact', async () => {
    await configure()
    canvasApi.listArtifacts.mockResolvedValue([{ name: 'r', version: 1, session_id: 'c2' }])
    mount('/sessions/alpha')
    await waitFor(() => expect(canvasApi.listArtifacts).toHaveBeenCalled())
    await within(screen.getByRole('main')).findByRole('heading', { name: 'alpha' })
    expect(views()).toEqual(['Chat'])
  })

  test('Canvas is shown with an artifact of the session', async () => {
    await configure()
    canvasApi.listArtifacts.mockResolvedValue([{ name: 'r', version: 1, session_id: 'c1' }])
    mount('/sessions/alpha')
    await waitFor(() => expect(views()).toEqual(['Chat', 'Canvas']))
  })

  test.each([
    ['a list without an own artifact', () => canvasApi.listArtifacts.mockResolvedValue([{ name: 'r', version: 1, session_id: 'c2' }])],
    ['a rejecting list', () => canvasApi.listArtifacts.mockRejectedValue(new Error('canvas down'))],
  ])('the Canvas path leaves for the session chat path with %s', async (_name, setup) => {
    await configure()
    setup()
    const router = mountRouter('/sessions/alpha/canvas')
    await waitFor(() => expect(where(router)).toBe('/sessions/alpha'))
    expect(views()).toEqual(['Chat'])
  })

  test('Canvas appears after an artifact event of the session', async () => {
    await configure()
    mount('/sessions/alpha')
    await waitFor(() => expect(stream.artifactOpts).not.toBeNull())
    await waitFor(() => expect(canvasApi.listArtifacts).toHaveBeenCalledTimes(1))
    expect(views()).toEqual(['Chat'])
    canvasApi.listArtifacts.mockResolvedValue([{ name: 'r', version: 1, session_id: 'c1' }])
    act(() => stream.artifactOpts!.onEvent({ name: 'r', version: 1 }, { type: 'artifact', id: '1' }))
    await waitFor(() => expect(views()).toEqual(['Chat', 'Canvas']))
  })

  test('the Canvas path is not bounced to Chat before the artifact list loads', async () => {
    await configure()
    let release: (v: unknown) => void = () => {}
    canvasApi.listArtifacts.mockReturnValue(new Promise((r) => (release = r)))
    const router = mountRouter('/sessions/alpha/canvas')
    await within(screen.getByRole('main')).findByRole('heading', { name: 'alpha' })
    expect(where(router)).toBe('/sessions/alpha/canvas')
    release([{ name: 'r', version: 1, session_id: 'c1' }])
    await waitFor(() => expect(views()).toEqual(['Chat', 'Canvas']))
    expect(where(router)).toBe('/sessions/alpha/canvas')
  })
})

describe('session tabs resilience', () => {
  const configure = (ids: string[]) =>
    loadConfig(async () => new Response(JSON.stringify({ backends: ids.map((id) => ({ id, label: id, basePath: `/${id}/api/v1` })) })))
  beforeEach(() => {
    specsApi.getSpec.mockResolvedValue(spec({ key: 'S-2', title: 'Tabs spec' }))
    specsApi.listSteps.mockResolvedValue({ items: [], steps_version: 1 })
  })
  const working = () => tasksApi.listTasks.mockResolvedValue({ items: [task({ key: 'T-2', status: 'in_progress', spec: 'S-2' })], next_cursor: null })

  test('a failing first progress load on /progress lands on Chat with the bare URL', async () => {
    await configure(['orchestrator', 'taskboard'])
    tasksApi.listTasks.mockRejectedValue(new Error('taskboard down'))
    const router = mountRouter('/sessions/alpha/progress')
    await waitFor(() => expect(where(router)).toBe('/sessions/alpha'))
    expect(views()).toEqual(['Chat'])
  })

  test('a progress load error of one session does not make the next session read as gone', async () => {
    await configure(['orchestrator', 'taskboard'])
    tasksApi.listTasks.mockRejectedValue(new Error('taskboard down'))
    const router = mountRouter('/sessions/alpha')
    await waitFor(() => expect(tasksApi.listTasks).toHaveBeenCalled())
    let release: (v: unknown) => void = () => {}
    tasksApi.listTasks.mockReturnValue(new Promise((r) => (release = r)))
    await act(() => router.navigate('/sessions/beta/progress'))
    await within(screen.getByRole('main')).findByRole('heading', { name: 'beta' })
    expect(where(router)).toBe('/sessions/beta/progress')
    release({ items: [task({ key: 'T-2', status: 'in_progress', spec: 'S-2' })], next_cursor: null })
    expect(await screen.findByRole('link', { name: /S-2 Tabs spec/ })).toBeTruthy()
    expect(where(router)).toBe('/sessions/beta/progress')
  })

  test('tabs are keyboard operable and linked to their panels', async () => {
    await configure(['orchestrator', 'taskboard'])
    working()
    const router = mountRouter('/sessions/alpha')
    const strip = () => within(screen.getByRole('tablist', { name: 'Session views' }))
    await screen.findByRole('tablist', { name: 'Session views' })
    const chat = await strip().findByRole('tab', { name: 'Chat' })
    await strip().findByRole('tab', { name: 'Progress' })
    chat.focus()
    fireEvent.keyDown(chat, { key: 'ArrowRight' })
    await waitFor(() => expect(where(router)).toBe('/sessions/alpha/progress'))
    const progress = strip().getByRole('tab', { name: 'Progress' })
    const panel = await screen.findByRole('tabpanel', { name: 'Progress' })
    expect(progress.getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(progress.id)
  })
})

describe('ribbon retirement', () => {
  test('ribbon_files_retired', () => {
    // Filesystem check via Vite's glob (keys only, nothing is imported), independent of git state.
    const onDisk = Object.keys(import.meta.glob(['./ribbon/*', './layout/*']))
    for (const gone of ['./ribbon/Ribbon.tsx', './ribbon/ClusterRow.tsx', './ribbon/Ribbon.test.tsx', './layout/Shell.tsx']) {
      expect(onDisk).not.toContain(gone)
    }
    expect(onDisk).toContain('./ribbon/useSessions.ts')
  })
})

describe('App session tabs, spec assignee', () => {
  const configure = (ids: string[]) =>
    loadConfig(async () => new Response(JSON.stringify({ backends: ids.map((id) => ({ id, label: id, basePath: `/${id}/api/v1` })) })))
  beforeEach(() => {
    specsApi.getSpec.mockResolvedValue(spec({ key: 'S-2', title: 'Tabs spec' }))
    specsApi.listSteps.mockResolvedValue({ items: [], steps_version: 1 })
    tasksApi.listTasks.mockResolvedValue({ items: [], next_cursor: null })
  })

  test('Progress is present for a session that is a spec assignee and has no task', async () => {
    await configure(['orchestrator', 'taskboard'])
    specsApi.listSpecs.mockResolvedValue({ items: [spec({ key: 'S-2', status: 'approved', assignee_session: 'c1' })], next_cursor: null })
    mount('/sessions/alpha')
    await waitFor(() => expect(views()).toEqual(['Chat', 'Progress']))
    expect(specsApi.listSpecs).toHaveBeenCalledWith({ assignee_session: 'c1' })
  })
})
