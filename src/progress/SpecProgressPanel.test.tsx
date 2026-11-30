// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { spec, step } from '../specs/testUtils'
import { task } from '../tasks/testUtils'
import { setViewport } from '../test/viewport'
import { theme } from '../theme'
import { SpecProgressPanel } from './SpecProgressPanel'

const api = vi.hoisted(() => ({ listTasks: vi.fn(), getSpec: vi.fn(), listSteps: vi.fn() }))
vi.mock('../tasks/api', async (orig) => ({ ...(await orig<typeof import('../tasks/api')>()), listTasks: api.listTasks, taskStreamUrl: () => '/tb/stream' }))
vi.mock('../specs/api', async (orig) => ({
  ...(await orig<typeof import('../specs/api')>()), getSpec: api.getSpec, listSteps: api.listSteps, specStreamUrl: () => '/tb/stream',
}))
vi.mock('../api/stream', () => ({ openStream: () => ({ close: () => {} }) }))

const mount = () =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <SpecProgressPanel sessionId="sess-a" />
      </MemoryRouter>
    </ThemeProvider>,
  )

const working = [
  task({ key: 'T-1', title: 'Older work', status: 'in_progress', spec: 'S-1', updated_at: '2026-11-01T10:00:00Z' }),
  task({ key: 'T-2', title: 'Wire the panel', status: 'in_progress', spec: 'S-2', open_decisions: 1, updated_at: '2026-11-02T10:00:00Z' }),
]
const steps = [
  step({ key: 'T-11', step: 1, title: 'Schema', status: 'done' }),
  step({ key: 'T-12', step: 2, title: 'Routes', status: 'open', ready: true }),
  step({ key: 'T-13', step: 3, title: 'Web', status: 'dropped' }),
]

const specTasks = [
  task({ key: 'T-2', title: 'Wire the panel', status: 'in_progress', spec: 'S-2', open_decisions: 1 }),
  task({ key: 'T-20', title: 'Other agent work', status: 'done', spec: 'S-2' }),
  task({ key: 'T-21', title: 'Dropped idea', status: 'dropped', spec: 'S-2' }),
  task({ key: 'T-12', title: 'Routes', status: 'open', spec: 'S-2', step: 2 }),
]

beforeEach(() => {
  setViewport(1440)
  for (const f of Object.values(api)) f.mockReset()
  api.listTasks.mockImplementation(async (q: { spec?: string }) => ({ items: q.spec ? specTasks : working, next_cursor: null }))
  api.getSpec.mockImplementation(async (key: string) => spec({ key, title: 'Progress panel', status: 'approved' }))
  api.listSteps.mockResolvedValue({ items: steps, steps_version: 1 })
})
afterEach(cleanup)

const href = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href')

describe('SpecProgressPanel', () => {
  test('greys the panel with no spec in progress when no in_progress task of the session is on a spec', async () => {
    api.listTasks.mockResolvedValue({ items: [task({ status: 'in_progress' }), task({ key: 'T-3', status: 'open', spec: 'S-1' })], next_cursor: null })
    mount()
    const panel = await screen.findByText('No spec in progress')
    expect(panel.closest('[role="group"][aria-disabled="true"]')).not.toBeNull()
    expect(api.listTasks).toHaveBeenCalledWith({ session: 'sess-a', status: 'active', cursor: undefined })
    expect(api.getSpec).not.toHaveBeenCalled()
  })

  test('follows the session task pages so an in_progress task on a later page is found', async () => {
    api.listTasks.mockImplementation(async (q: { spec?: string; cursor?: string }) => {
      if (q.spec) return { items: specTasks, next_cursor: null }
      return q.cursor ? { items: working, next_cursor: null } : { items: [task({ key: 'T-0', status: 'open' })], next_cursor: 'c2' }
    })
    mount()
    expect(await screen.findByRole('link', { name: /S-2 Progress panel/ })).toBeTruthy()
    expect(api.listTasks).toHaveBeenCalledWith({ session: 'sess-a', status: 'active', cursor: 'c2' })
  })

})

describe('SpecProgressPanel session and errors', () => {
  test('drops the previous session spec at once when the session changes', async () => {
    const ui = (id: string) => (
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <SpecProgressPanel sessionId={id} />
        </MemoryRouter>
      </ThemeProvider>
    )
    const { rerender } = render(ui('sess-a'))
    expect(await screen.findByRole('link', { name: /S-2 Progress panel/ })).toBeTruthy()
    api.listTasks.mockReturnValue(new Promise(() => {}))
    rerender(ui('sess-b'))
    expect(screen.queryByRole('link', { name: /S-2 Progress panel/ })).toBeNull()
    expect(screen.getByText('No spec in progress')).toBeTruthy()
  })

  test('keeps the data and shows a stale hint when a later poll fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      mount()
      await screen.findByRole('link', { name: /S-2 Progress panel/ })
      api.listTasks.mockRejectedValue(new Error('boom'))
      await vi.advanceTimersByTimeAsync(10_000)
      expect(await screen.findByText('Progress unavailable: boom')).toBeTruthy()
      expect(screen.getByRole('link', { name: /S-2 Progress panel/ })).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  test('shows the spec of the latest in_progress task with its tasks and steps as links and marks the current step', async () => {
    mount()
    expect(await screen.findByRole('link', { name: /S-2 Progress panel/ })).toHaveProperty('href', expect.stringMatching(/\/specs\/S-2$/))
    expect(screen.getByText('approved')).toBeTruthy()
    const t = screen.getByRole('link', { name: /T-2 Wire the panel/ })
    expect(t.getAttribute('href')).toBe('/tasks/T-2')
    expect(within(t.closest('li') as HTMLElement).getByText('in_progress')).toBeTruthy()
    expect(within(t.closest('li') as HTMLElement).getByText('1 open decision')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /T-1 Older work/ })).toBeNull()
    expect(api.listTasks).toHaveBeenCalledWith({ spec: 'S-2', status: 'all', cursor: undefined })
    expect(steps.map((s) => href(new RegExp(s.title)))).toEqual(['/tasks/T-11', '/tasks/T-12', '/tasks/T-13'])
    expect(screen.getByRole('link', { name: /Routes/ }).getAttribute('aria-current')).toBe('step')
    expect(screen.getByRole('link', { name: /Schema/ }).getAttribute('aria-current')).toBeNull()
  })

  test('lists the spec tasks of other agents of every status, not only the session ones, and shows plan steps only in Steps', async () => {
    mount()
    const other = await screen.findByRole('link', { name: /T-20 Other agent work/ })
    expect(within(other.closest('li') as HTMLElement).getByText('done')).toBeTruthy()
    expect(screen.getByRole('link', { name: /T-21 Dropped idea/ })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Tasks' })).queryByRole('link', { name: /Routes/ })).toBeNull()
    expect(screen.getAllByRole('link', { name: /Routes/ })).toHaveLength(1)
  })

  test.each([
    ['plan steps, dropped not counted', steps, '1/2 done'],
    ['the spec tasks, dropped not counted, when the plan has no steps', [], '1/2 done'],
  ])('shows done over total of %s', async (_name, items, text) => {
    api.listSteps.mockResolvedValue({ items, steps_version: 1 })
    mount()
    expect(await screen.findByText(text)).toBeTruthy()
  })

  test('on a phone shows a strip collapsed to the spec key and done over total that expands on tap', async () => {
    setViewport(375, { coarse: true })
    mount()
    const strip = await screen.findByRole('button', { name: /S-2 1\/2 done/ })
    expect(strip.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: /Routes/ })).toBeNull()
    await userEvent.click(strip)
    expect(strip.getAttribute('aria-expanded')).toBe('true')
    expect(await screen.findByRole('link', { name: /Routes/ })).toBeTruthy()
  })

  test('on a phone renders nothing when no spec is in progress', async () => {
    setViewport(375, { coarse: true })
    api.listTasks.mockResolvedValue({ items: [], next_cursor: null })
    const { container } = mount()
    await vi.waitFor(() => expect(api.listTasks).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(container.textContent).toBe('')
  })
})
