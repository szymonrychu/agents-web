// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError } from '../api/client'
import { ApprovalPage } from '../approvals/ApprovalPage'
import type { Approval } from '../approvals/api'
import { PageHeader } from '../layout/PageHeader'
import { RefLink } from '../mindmap/RefLink'
import { SpecProgressPanel } from '../progress/SpecProgressPanel'
import type { SpecProgress } from '../progress/specProgress'
import { DecisionCard } from '../tasks/DecisionCard'
import { TaskDetail } from '../tasks/TaskDetail'
import { decision, task } from '../tasks/testUtils'
import { theme } from '../theme'
import { setViewport } from '../test/viewport'

const approvals = vi.hoisted(() => ({ listApprovals: vi.fn() }))
vi.mock('../approvals/api', async (orig) => ({ ...(await orig<typeof import('../approvals/api')>()), ...approvals }))
const progress = vi.hoisted(() => ({ loadSpecProgress: vi.fn() }))
vi.mock('../progress/specProgress', async (orig) => ({ ...(await orig<typeof import('../progress/specProgress')>()), ...progress }))
const tasks = vi.hoisted(() => ({ getTask: vi.fn() }))
vi.mock('../tasks/api', async (orig) => ({ ...(await orig<typeof import('../tasks/api')>()), ...tasks }))
vi.mock('../tasks/useTaskStream', () => ({ useTaskStream: () => {} }))
vi.mock('../specs/useSpecStream', () => ({ useSpecStream: () => {} }))

const approval: Approval = { ...decision({ id: 4, kind: 'approval', options: [] }), task_key: 'T-2', url: 'https://x/T-2', task_title: 'Task two', project: 'alpha' }
const specProgress = {
  spec: { key: 'S-1', title: 'Routes', status: 'approved' },
  tasks: [task({ key: 'T-3', title: 'Side task' })],
  steps: [{ ...task({ key: 'T-4', title: 'Step one', status: 'in_progress' }), step: 1, ready: true }],
} as unknown as SpecProgress

beforeEach(() => {
  setViewport(1440)
  approvals.listApprovals.mockImplementation(async ({ status }: { status?: string } = {}) => ({ items: status === 'open' ? [approval] : [] }))
  progress.loadSpecProgress.mockResolvedValue(specProgress)
  tasks.getTask.mockRejectedValue(new ApiError(404, 'not_found', 'no task'))
})
afterEach(cleanup)

// site, element, the link's accessible name, the path it must point at (before ?project=)
const SITES: [string, ReactElement, string | RegExp, string][] = [
  ['progress panel spec', <SpecProgressPanel sessionId="s1" />, 'S-1 Routes', '/specs/S-1'],
  ['progress panel task', <SpecProgressPanel sessionId="s1" />, 'T-3 Side task', '/tasks/T-3'],
  ['progress panel step', <SpecProgressPanel sessionId="s1" />, '1. Step one', '/tasks/T-4'],
  ['approval page Back', <ApprovalPage id={4} />, 'Back', '/approvals'],
  ['approval page task', <ApprovalPage id={4} />, 'Task two', '/tasks/T-2'],
  ['task not found Back', <TaskDetail taskKey="T-9" />, 'Back to tasks', '/tasks'],
  ['superseded decision', <DecisionCard taskKey="T-1" decision={decision({ status: 'withdrawn', superseded_by: 6, superseded_by_task_key: 'T-5' })} onChanged={() => {}} />, 'Superseded by decision #6', '/tasks/T-5'],
  ['mind map reference', <RefLink refKey="S-2" />, 'S-2', '/specs/S-2'],
  ['page header Back', <PageHeader title="Specs" backTo="/" />, 'Back', '/'],
]

describe('in-app links keep ?project=', () => {
  test.each(SITES)('%s', async (_site, ui, name, path) => {
    render(<ThemeProvider theme={theme}><MemoryRouter initialEntries={['/x?project=alpha']}>{ui}</MemoryRouter></ThemeProvider>)
    const link = await screen.findByRole('link', { name })
    expect(link.getAttribute('href')).toBe(`${path}?project=alpha`)
  })
})
