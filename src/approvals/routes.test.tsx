// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { decision } from '../tasks/testUtils'
import { theme } from '../theme'
import type { Approval } from './api'
import { ApprovalsRoute } from './routes'

const api = vi.hoisted(() => ({ listApprovals: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
vi.mock('./ApprovalsPage', () => ({ ApprovalsPage: () => <p>approvals list</p> }))

const ap = (id: number): Approval => ({
  ...decision({ id, kind: 'approval', question: `Q${id}`, options: [], asking_slug: 'beta', expires_at: '2099-01-01T00:00:00Z' }),
  task_key: 'T-1', url: 'https://x/T-1', task_title: 'Task one', project: 'p',
})

beforeEach(() => api.listApprovals.mockImplementation(async ({ status }: { status?: string } = {}) => ({ items: status === 'open' ? [ap(1), ap(2)] : [] })))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const at = (path: string) =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/approvals/*" element={<ApprovalsRoute />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  )

test('/approvals renders the list', () => {
  at('/approvals')
  expect(screen.getByText('approvals list')).toBeTruthy()
})

test('/approvals/<id> shows that approval, found in the approvals list', async () => {
  at('/approvals/2')
  expect(await screen.findByRole('heading', { name: 'D-2' })).toBeTruthy()
  expect(screen.getByText('Q2')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Task one' }).getAttribute('href')).toBe('/tasks/T-1')
  for (const status of ['open', 'closed']) expect(api.listApprovals).toHaveBeenCalledWith({ status, limit: 200 })
})

/** 200 open approvals (a full page) with ids from 1000 on. */
const fullOpenPage = Array.from({ length: 200 }, (_, i) => ap(1000 + i))

test('/approvals/<id> finds an approval beyond the first page of every status', async () => {
  api.listApprovals.mockImplementation(async ({ status }: { status?: string } = {}) => ({ items: status === 'open' ? fullOpenPage : status === 'closed' ? [ap(7)] : [] }))
  at('/approvals/7')
  expect(await screen.findByText('Q7')).toBeTruthy()
})

test('/approvals/<id> shows a lapsed-open approval that only status=closed returns', async () => {
  const lapsed = { ...ap(5), status: 'open' as const, expires_at: '2000-01-01T00:00:00Z' }
  api.listApprovals.mockImplementation(async ({ status }: { status?: string } = {}) => ({ items: status === 'closed' ? [lapsed] : [] }))
  at('/approvals/5')
  expect(await screen.findByText('Q5')).toBeTruthy()
  expect(screen.queryByTestId('not-found')).toBeNull()
})

test('/approvals/<id> missing from a full page is unknown, not not found', async () => {
  api.listApprovals.mockImplementation(async ({ status }: { status?: string } = {}) => ({ items: status === 'open' ? fullOpenPage : [] }))
  at('/approvals/7')
  expect(await screen.findByText('D-7 is not among the approvals the taskboard lists.')).toBeTruthy()
  expect(screen.queryByTestId('not-found')).toBeNull()
})

test.each(['/approvals/99', '/approvals/2/x'])('%s renders not found', async (path) => {
  at(path)
  expect(await screen.findByTestId('not-found')).toBeTruthy()
})
