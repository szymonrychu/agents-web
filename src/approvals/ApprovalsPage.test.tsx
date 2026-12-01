// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { decision } from '../tasks/testUtils'
import { theme } from '../theme'
import type { Approval } from './api'
import { ApprovalsPage } from './ApprovalsPage'

const api = vi.hoisted(() => ({ listApprovals: vi.fn(), answerApprovals: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))

const ap = (id: number, slug: string, over: Partial<Approval> = {}): Approval => ({
  ...decision({ id, kind: 'approval', question: `Q${id}`, options: [], asking_slug: slug, expires_at: '2099-01-01T00:00:00Z' }),
  task_key: 'T-1', url: 'https://x/T-1', task_title: 'Task one', project: 'p', ...over,
})

let openItems: Approval[] = []

beforeEach(() => {
  api.listApprovals.mockReset()
  api.answerApprovals.mockReset()
  openItems = [ap(1, 'beta'), ap(2, 'beta'), ap(3, 'gamma')]
  api.listApprovals.mockImplementation(async (q: { status: string; cursor?: string }) =>
    q.status === 'closed' ? { items: [], next_cursor: null } : { items: openItems },
  )
})
afterEach(cleanup)

const mount = () =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <ApprovalsPage />
      </MemoryRouter>
    </ThemeProvider>,
  )

test('groups open approvals by asker', async () => {
  mount()
  expect(await screen.findByText('beta (2)')).toBeTruthy()
  expect(screen.getByText('gamma (1)')).toBeTruthy()
  expect(api.listApprovals).toHaveBeenCalledWith({ status: 'open' })
  expect(screen.getAllByRole('link', { name: 'Task one' })[0].getAttribute('href')).toBe('/tasks/T-1')
  expect(screen.getByRole('link', { name: 'Open D-3' }).getAttribute('href')).toBe('/approvals/3')
})

test('Go selected sends only the checked ids', async () => {
  api.answerApprovals.mockResolvedValue({ items: [] })
  mount()
  await screen.findByText('beta (2)')
  expect((screen.getByRole('button', { name: 'Go selected (0)' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByLabelText('D-1'))
  fireEvent.click(screen.getByLabelText('D-3'))
  fireEvent.click(screen.getByRole('button', { name: 'Go selected (2)' }))
  await waitFor(() => expect(api.answerApprovals).toHaveBeenCalledWith([{ id: 1, verdict: 'go' }, { id: 3, verdict: 'go' }]))
})

test('Go all sends every listed id and shows per-item results', async () => {
  api.answerApprovals.mockResolvedValue({ items: [{ id: 1, result: 'answered', task_key: 'T-1' }, { id: 2, result: 'expired', task_key: 'T-1' }] })
  mount()
  await screen.findByText('beta (2)')
  fireEvent.click(screen.getByRole('button', { name: 'Go all (3)' }))
  expect(await screen.findByText('D-1: Answered')).toBeTruthy()
  expect(screen.getByText('D-2: Expired')).toBeTruthy()
  expect(api.answerApprovals).toHaveBeenCalledWith([{ id: 1, verdict: 'go' }, { id: 2, verdict: 'go' }, { id: 3, verdict: 'go' }])
  await waitFor(() => expect(api.listApprovals.mock.calls.filter(([q]) => q.status === 'open')).toHaveLength(2))
})

test('empty list says so', async () => {
  openItems = []
  mount()
  expect(await screen.findByText('No open approvals')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Go all (0)' }) as HTMLButtonElement).disabled).toBe(true)
})

const closed = (id: number, over: Partial<Approval> = {}): Approval =>
  ap(id, 'beta', { status: 'answered', answer: { choice: 0, label: 'Go' }, answered_via: 'web', answered_at: '2026-11-02T10:00:00Z', task_key: 'T-9', task_title: 'Done task', ...over })

const mockClosed = (pages: { items: Approval[]; next_cursor: string | null }[]) => {
  let n = 0
  api.listApprovals.mockImplementation(async (q: { status: string; cursor?: string }) =>
    q.status === 'closed' ? pages[Math.min(n++, pages.length - 1)] : { items: openItems },
  )
}

test('Recent lists closed approvals with verdict, via, task link and Open link', async () => {
  mockClosed([{ items: [closed(7), closed(8, { status: 'expired', answer: null, answered_via: null, answered_at: null }), closed(9, { status: 'withdrawn', answer: null, answered_via: 'agent', answered_at: null })], next_cursor: null }])
  mount()
  expect(await screen.findByRole('heading', { name: 'Recent' })).toBeTruthy()
  expect(screen.getByText(/D-7: Go via web/)).toBeTruthy()
  expect(screen.getByText(/D-8: Expired/)).toBeTruthy()
  expect(screen.getByText(/D-9: Withdrawn via agent/)).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Done task' })[0].getAttribute('href')).toBe('/tasks/T-9')
  expect(screen.getByRole('link', { name: 'Open D-7' }).getAttribute('href')).toBe('/approvals/7')
  expect(api.listApprovals).toHaveBeenCalledWith({ status: 'closed', limit: 20 })
})

test('Recent still shows when no approval is open', async () => {
  openItems = []
  mockClosed([{ items: [closed(7)], next_cursor: null }])
  mount()
  expect(await screen.findByText('No open approvals')).toBeTruthy()
  expect(await screen.findByText(/D-7: Go via web/)).toBeTruthy()
})

test('Load more appends the next page by cursor and hides at the end', async () => {
  mockClosed([{ items: [closed(7)], next_cursor: 'c1' }, { items: [closed(6)], next_cursor: null }])
  mount()
  await screen.findByText(/D-7:/)
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
  expect(await screen.findByText(/D-6:/)).toBeTruthy()
  expect(screen.getByText(/D-7:/)).toBeTruthy()
  expect(api.listApprovals).toHaveBeenCalledWith({ status: 'closed', limit: 20, cursor: 'c1' })
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
})

test('a failed Recent load shows the error and keeps the open section', async () => {
  api.listApprovals.mockImplementation(async (q: { status: string }) => {
    if (q.status === 'closed') throw new Error('recent boom')
    return { items: openItems }
  })
  mount()
  expect(await screen.findByText(/recent boom/)).toBeTruthy()
  expect(screen.getByText('beta (2)')).toBeTruthy()
})

test('answering reloads Recent from the first page', async () => {
  api.answerApprovals.mockResolvedValue({ items: [{ id: 1, result: 'answered', task_key: 'T-1' }] })
  mount()
  await screen.findByText('beta (2)')
  const closedCalls = () => api.listApprovals.mock.calls.filter(([q]) => q.status === 'closed').length
  await waitFor(() => expect(closedCalls()).toBe(1))
  fireEvent.click(screen.getByRole('button', { name: 'Go all (3)' }))
  await waitFor(() => expect(closedCalls()).toBe(2))
})

test('a double click on Load more appends the next page once', async () => {
  let release: (v: { items: Approval[]; next_cursor: string | null }) => void = () => {}
  api.listApprovals.mockImplementation(async (q: { status: string; cursor?: string }) => {
    if (q.status !== 'closed') return { items: openItems }
    if (!q.cursor) return { items: [closed(7)], next_cursor: 'c1' }
    return new Promise((res) => { release = res })
  })
  mount()
  await screen.findByText(/D-7:/)
  const btn = screen.getByRole('button', { name: 'Load more' })
  fireEvent.click(btn)
  fireEvent.click(btn)
  await waitFor(() => expect((screen.getByRole('button', { name: 'Load more' }) as HTMLButtonElement).disabled).toBe(true))
  release({ items: [closed(6)], next_cursor: null })
  expect(await screen.findByText(/D-6:/)).toBeTruthy()
  expect(screen.getAllByText(/D-6:/).length).toBe(1)
  const cursorCalls = api.listApprovals.mock.calls.filter(([q]) => q.cursor === 'c1')
  expect(cursorCalls.length).toBe(1)
})

test('answering after Load more drops appended pages and shows page 1', async () => {
  api.answerApprovals.mockResolvedValue({ items: [{ id: 1, result: 'answered', task_key: 'T-1' }] })
  let firsts = 0
  const releases: ((v: { items: Approval[]; next_cursor: string | null }) => void)[] = []
  api.listApprovals.mockImplementation(async (q: { status: string; cursor?: string }) => {
    if (q.status !== 'closed') return { items: openItems }
    if (q.cursor) return { items: [closed(5)], next_cursor: 'c2' }
    if (firsts++ === 0) return { items: [closed(7)], next_cursor: 'c1' }
    return new Promise((res) => { releases.push(res) })
  })
  mount()
  await screen.findByText(/D-7:/)
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByText(/D-5:/)
  fireEvent.click(screen.getByRole('button', { name: 'Go all (3)' }))
  // while the new first page loads: cursor cleared at once, old items stay visible
  await waitFor(() => expect(releases.length).toBeGreaterThan(0))
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  expect(screen.getByText(/D-7:/)).toBeTruthy()
  expect(screen.getByText(/D-5:/)).toBeTruthy()
  releases.forEach((r) => r({ items: [closed(8)], next_cursor: 'c9' }))
  expect(await screen.findByText(/D-8:/)).toBeTruthy()
  expect(screen.queryByText(/D-5:/)).toBeNull()
  expect(screen.queryByText(/D-7:/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Load more' })).toBeTruthy()
})
