// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { decision } from '../tasks/testUtils'
import { theme } from '../theme'
import type { Approval } from './api'
import { RecentApprovals } from './RecentApprovals'

const api = vi.hoisted(() => ({ listApprovals: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))

const closed = (over: Partial<Approval>): Approval => ({
  ...decision({ id: 7, kind: 'approval', options: [], status: 'answered', answer: { label: 'Go' }, answered_at: '2026-11-02T10:00:00Z', ...over }),
  task_key: 'T-1', url: 'https://x/T-1', task_title: 'Task one', project: 'p', ...over,
})

beforeEach(() => api.listApprovals.mockReset())
afterEach(cleanup)

const mount = () =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <RecentApprovals reloadKey={0} />
      </MemoryRouter>
    </ThemeProvider>,
  )

test.each([
  ['chat', 'D-7: Go answered in chat (msg-9)', 'msg-9'],
  [null, 'D-7: Go -', null],
  ['web', 'D-7: Go via web -', 'ref-1'],
])('recent approval answered_via %s renders the chat badge only for chat', async (via, text, ref) => {
  api.listApprovals.mockResolvedValue({ items: [closed({ answered_via: via, answer_ref: ref })], next_cursor: null })
  mount()
  expect(await screen.findByText(new RegExp(`^${text.replace(/[()]/g, '\\$&')}`))).toBeTruthy()
  expect(screen.queryAllByText(/answered in chat/).length).toBe(via === 'chat' ? 1 : 0)
})
