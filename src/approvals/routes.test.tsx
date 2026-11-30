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

beforeEach(() => api.listApprovals.mockResolvedValue({ items: [ap(1), ap(2)] }))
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
  expect(api.listApprovals).toHaveBeenCalledWith({ status: 'all' })
})

test.each(['/approvals/99', '/approvals/2/x'])('%s renders not found', async (path) => {
  at(path)
  expect(await screen.findByTestId('not-found')).toBeTruthy()
})
