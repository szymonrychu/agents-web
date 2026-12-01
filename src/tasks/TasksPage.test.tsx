// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { emittedCssFor } from '../test/emittedCss'
import { setViewport } from '../test/viewport'
import { spec } from '../specs/testUtils'
import { mountTasks, task } from './testUtils'

const ctx = vi.hoisted(() => ({ project: null as string | null, projects: [] as { slug: string; name: string }[] }))
vi.mock('../projects/ProjectContext', () => ({ useProject: () => ({ ...ctx, setProject: () => {} }) }))
const api = vi.hoisted(() => ({ listTasks: vi.fn(), createTask: vi.fn() }))
const specApi = vi.hoisted(() => ({ listSpecs: vi.fn() }))
vi.mock('../specs/api', async (orig) => ({ ...(await orig<typeof import('../specs/api')>()), ...specApi }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api, taskStreamUrl: () => '/tb/stream' }))
const stream = vi.hoisted(() => ({ opts: null as null | { onEvent: (d: unknown, i: { type: string; id: string }) => void } }))
vi.mock('../api/stream', () => ({
  openStream: (_url: string, opts: { onEvent: (d: unknown, i: { type: string; id: string }) => void }) => {
    stream.opts = opts
    return { close: () => {} }
  },
}))

async function pickSpec() {
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('combobox', { name: /Spec/ }))
  const opt = await screen.findByRole('option', { name: 'S-4 Gate work' })
  expect(screen.queryByRole('option', { name: /S-9/ })).toBeNull()
  await userEvent.click(opt)
}

const loc = () => screen.getByTestId('loc').textContent ?? ''
const lastCall = () => api.listTasks.mock.calls.at(-1)?.[0]

beforeEach(() => {
  setViewport(1440)
  api.listTasks.mockReset()
  api.createTask.mockReset()
  specApi.listSpecs.mockReset()
  specApi.listSpecs.mockResolvedValue({ items: [spec({ key: 'S-4', title: 'Gate work' }), spec({ key: 'S-9', title: 'Old', status: 'archived' })], next_cursor: null })
  api.listTasks.mockResolvedValue({ items: [task({ key: 'T-2', title: 'Blocked one', open_decisions: 2, blocked: true, labels: ['infra', 'p1'], assignee_session: 's1' }), task()], next_cursor: null })
})
afterEach(cleanup)

describe('tasks list', () => {
  test('default list excludes done and dropped', async () => {
    mountTasks('/tasks')
    await screen.findByText('First task')
    expect(lastCall()).toMatchObject({ status: 'active' })
    expect(loc()).toBe('/tasks')
  })

  test('Back is a link to the home page', async () => {
    mountTasks('/tasks')
    await screen.findByText('First task')
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/')
  })

  test('list is filtered by the selected project and shows it', async () => {
    ctx.project = 'infra'
    api.listTasks.mockResolvedValue({ items: [task({ project: 'infra' })], next_cursor: null })
    mountTasks('/tasks')
    await screen.findByText('First task')
    expect(lastCall()).toMatchObject({ project: 'infra' })
    expect(screen.getAllByText('infra', { selector: '.MuiChip-label' }).length).toBeGreaterThan(0)
    ctx.project = null
  })

  test('blocked chip shows open decision count', async () => {
    mountTasks('/tasks')
    expect(await screen.findByText('Blocked (2)')).toBeTruthy()
    expect(screen.getAllByText(/^Blocked \(/)).toHaveLength(1)
  })

  test('list shows label chips and the assignee link', async () => {
    mountTasks('/tasks')
    await screen.findByText('Blocked one')
    const row = screen.getByText('Blocked one').closest('tr') as HTMLElement
    expect(within(row).getByText('infra')).toBeTruthy()
    expect(within(row).getByText('p1')).toBeTruthy()
    expect(within(row).getByRole('link', { name: 's1' }).getAttribute('href')).toBe('/tasks?session=s1')
  })

  test('filters write status and session to the URL', async () => {
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(loc()).toBe('/tasks?status=done')
    await waitFor(() => expect(lastCall()).toMatchObject({ status: 'done' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Session' }), 'sess-9')
    expect(loc()).toBe('/tasks?status=done&session=sess-9')
    await userEvent.click(screen.getByRole('button', { name: 'Active' }))
    expect(loc()).toBe('/tasks?session=sess-9')
  })

  test('spec filter writes ?spec= and queries by spec', async () => {
    mountTasks('/tasks?spec=S-1')
    await screen.findByText('First task')
    expect(lastCall()).toMatchObject({ spec: 'S-1' })
    expect((screen.getByRole('textbox', { name: 'Spec' }) as HTMLInputElement).value).toBe('S-1')
    await userEvent.clear(screen.getByRole('textbox', { name: 'Spec' }))
    expect(loc()).toBe('/tasks')
    await waitFor(() => expect(lastCall().spec).toBeUndefined())
    await userEvent.type(screen.getByRole('textbox', { name: 'Spec' }), 'S-2')
    expect(loc()).toBe('/tasks?spec=S-2')
  })

  test('label filter writes repeated label params to the URL', async () => {
    mountTasks('/tasks')
    await screen.findByText('First task')
    const input = screen.getByRole('combobox', { name: 'Labels' })
    await userEvent.type(input, 'a{Enter}')
    await userEvent.type(input, 'b{Enter}')
    expect(loc()).toBe('/tasks?label=a&label=b')
    await waitFor(() => expect(lastCall()).toMatchObject({ labels: ['a', 'b'] }))
  })

  test('chip click adds the label filter', async () => {
    mountTasks('/tasks?label=p1')
    await screen.findByText('Blocked one')
    const row = screen.getByText('Blocked one').closest('tr') as HTMLElement
    await userEvent.click(within(row).getByText('infra'))
    expect(loc()).toBe('/tasks?label=p1&label=infra')
    await userEvent.click(within(row).getByText('infra'))
    expect(loc()).toBe('/tasks?label=p1&label=infra')
  })

  test('a stream event refetches the list', async () => {
    mountTasks('/tasks')
    await screen.findByText('First task')
    const n = api.listTasks.mock.calls.length
    await act(async () => stream.opts?.onEvent({ key: 'T-9' }, { type: 'task_changed', id: '1' }))
    await waitFor(() => expect(api.listTasks.mock.calls.length).toBeGreaterThan(n))
  })

  test('create dialog posts a task with labels and opens it', async () => {
    ctx.project = 'infra'
    api.createTask.mockResolvedValue(task({ key: 'T-7' }))
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Write docs')
    await userEvent.type(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Labels' }), 'Docs{Enter}')
    await pickSpec()
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(api.createTask).toHaveBeenCalled())
    expect(api.createTask.mock.calls[0][0]).toMatchObject({ title: 'Write docs', kind: 'task', labels: ['docs'], project: 'infra', spec: 'S-4' })
    ctx.project = null
    await waitFor(() => expect(loc()).toBe('/tasks/T-7'))
  })

  test('a task needs a spec before Create is enabled', async () => {
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Write docs')
    const create = screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement
    expect(create.disabled).toBe(true)
    await pickSpec()
    expect(create.disabled).toBe(false)
  })

  test('an idea is created without a spec', async () => {
    api.createTask.mockResolvedValue(task({ key: 'T-8' }))
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.click(screen.getByRole('button', { name: 'Idea' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Maybe')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(api.createTask).toHaveBeenCalled())
    expect(api.createTask.mock.calls[0][0]).toMatchObject({ kind: 'idea' })
    expect(api.createTask.mock.calls[0][0]).not.toHaveProperty('spec')
  })

  test('a spec_required error from the server is shown', async () => {
    api.createTask.mockRejectedValue(Object.assign(new Error('a task needs a spec'), { code: 'spec_required' }))
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Write docs')
    await pickSpec()
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('spec_required: a task needs a spec')).toBeTruthy()
  })

  test('switching project clears the chosen spec', async () => {
    ctx.projects = [{ slug: 'infra', name: 'Infra' }, { slug: 'ops', name: 'Ops' }]
    ctx.project = 'infra'
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    await pickSpec()
    const dlg = within(screen.getByRole('dialog'))
    expect(dlg.getByRole('combobox', { name: /Spec/ }).textContent).toContain('S-4')
    await userEvent.click(dlg.getByRole('combobox', { name: 'Project' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Ops' }))
    await waitFor(() => expect(dlg.getByRole('combobox', { name: /Spec/ }).textContent).not.toContain('S-4'))
    ctx.project = null
    ctx.projects = []
  })

  test('a spec list load error is shown separately from the create error', async () => {
    specApi.listSpecs.mockRejectedValue(new Error('taskboard down'))
    mountTasks('/tasks')
    await screen.findByText('First task')
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(await screen.findByText('taskboard down')).toBeTruthy()
  })

  test('create dialog defaults to the project selected when it opens', async () => {
    ctx.projects = [{ slug: 'infra', name: 'Infra' }, { slug: 'ops', name: 'Ops' }]
    ctx.project = 'infra'
    mountTasks('/tasks')
    await screen.findByText('First task')
    ctx.project = 'ops'
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Project' }).textContent).toBe('Ops')
    ctx.project = null
    ctx.projects = []
  })
})

describe('tasks on phones', () => {
  test('one card per task with key, title, status and labels', async () => {
    setViewport(375, { coarse: true })
    api.listTasks.mockResolvedValue({ items: [task({ key: 'T-2', title: 'Blocked one', open_decisions: 2, labels: ['infra'], project: 'agents', assignee_session: 's1' }), task()], next_cursor: null })
    mountTasks('/tasks')
    const card = await screen.findByRole('article', { name: 'Task T-2' })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    const c = within(card)
    expect(c.getByRole('link', { name: 'T-2' })).toBeTruthy()
    expect(c.getByText('Blocked one')).toBeTruthy()
    for (const label of ['Status', 'Labels', 'Project', 'Assignee']) expect(c.getByText(label, { selector: 'dt' })).toBeTruthy()
    expect(c.getByText('infra')).toBeTruthy()
    expect(c.getByText('agents')).toBeTruthy()
    expect(c.getByRole('link', { name: 's1' })).toBeTruthy()
  })

  test('unassigned tasks and empty labels render a dash in the card', async () => {
    setViewport(375, { coarse: true })
    mountTasks('/tasks')
    const card = await screen.findByRole('article', { name: 'Task T-1' })
    const dd = (name: string) => within(card).getByText(name, { selector: 'dt' }).nextElementSibling as HTMLElement
    expect(dd('Assignee').textContent).toBe('-')
    expect(dd('Labels').textContent).toBe('-')
  })

  test('the key never wraps', async () => {
    setViewport(375, { coarse: true })
    mountTasks('/tasks')
    const link = await screen.findByRole('link', { name: 'T-2' })
    expect(emittedCssFor(link)).toMatch(/white-space:\s*nowrap/)
  })
})
