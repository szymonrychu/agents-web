// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { setViewport } from '../test/viewport'
import { ApiError } from '../api/client'
import { task } from '../tasks/testUtils'
import { mountSpecs, spec, specDoc } from './testUtils'

const api = vi.hoisted(() => ({ getSpec: vi.fn(), patchSpec: vi.fn(), createComment: vi.fn(), getTask: vi.fn() }))
vi.mock('./PlanTab', () => ({ PlanTab: ({ specKey }: { specKey: string }) => <div data-testid="plan-tab">{specKey}</div> }))
vi.mock('./GatePanel', () => ({ GatePanel: ({ onApprove }: { onApprove: () => void }) => <button onClick={onApprove}>gate approve</button> }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api, specStreamUrl: () => '/tb/stream' }))
vi.mock('../tasks/api', async (orig) => ({ ...(await orig<typeof import('../tasks/api')>()), getTask: api.getTask }))
const stream = vi.hoisted(() => ({ opts: null as null | { onEvent: (d: unknown, i: { type: string; id: string }) => void } }))
vi.mock('../api/stream', () => ({
  openStream: (_url: string, opts: NonNullable<typeof stream.opts>) => {
    stream.opts = opts
    return { close: () => {} }
  },
}))

const full = (over = {}) =>
  spec({ status: 'review', labels: ['plans'], documents: [specDoc(), specDoc({ path: 'research/topic.md', version: 1, size: 9 })], tasks: ['T-4'], open_comments: 2, ...over })

beforeEach(() => {
  setViewport(1440)
  for (const f of Object.values(api)) f.mockReset()
  api.getSpec.mockResolvedValue(full())
  api.getTask.mockResolvedValue(task({ key: 'T-4', title: 'Gate task', open_decisions: 1 }))
  api.patchSpec.mockResolvedValue(full({ status: 'approved' }))
  api.createComment.mockResolvedValue({})
})
afterEach(cleanup)

describe('spec page', () => {
  test('a blocked spec shows the blocked chip with the previous status and the counts', async () => {
    api.getSpec.mockResolvedValue(full({ status: 'blocked', previous_status: 'approved', open_questions: 1, pending_approvals: 3 }))
    mountSpecs('/specs/S-1')
    expect(await screen.findByText('blocked (was approved: 1 open question, 3 pending approvals)')).toBeTruthy()
  })

  test('tabs Documents, Plan and Gate; Documents is first and Plan and Gate mount only when picked', async () => {
    mountSpecs('/specs/S-1')
    await screen.findByText('Task plans')
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Documents', 'Plan', 'Gate'])
    expect(screen.queryByTestId('plan-tab')).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Plan' }))
    expect(screen.getByTestId('plan-tab').textContent).toBe('S-1')
    expect(screen.queryByRole('link', { name: 'research/topic.md' })).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Gate' }))
    await userEvent.click(screen.getByRole('button', { name: 'gate approve' }))
    expect(api.patchSpec).toHaveBeenCalledWith('S-1', { version: 2, status: 'approved' })
  })

  test('bundle shows title, status, documents with versions, linked tasks with open decisions and the open comment count', async () => {
    mountSpecs('/specs/S-1')
    await screen.findByText('Task plans')
    expect(screen.getByText('review')).toBeTruthy()
    expect(screen.getByText('2 open comments')).toBeTruthy()
    const doc = screen.getByRole('link', { name: 'research/topic.md' })
    expect(doc.getAttribute('href')).toBe('/specs/S-1/doc/research/topic.md')
    expect(screen.getByText('v1')).toBeTruthy()
    expect(await screen.findByText('Gate task')).toBeTruthy()
    expect(screen.getByText('Blocked (1)')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'T-4' }).getAttribute('href')).toBe('/tasks/T-4')
  })

  test('shows the trigger state from spec.starts', async () => {
    api.getSpec.mockResolvedValue(full({ starts: [{ id: 1, ordinal: 1, status: 'handled', mode: 'started', project: 'default', position: null, hold_reason: null, slug: 'impl-1', session_id: 's-3', error: null, created_at: '2026-11-14T10:00:00Z', updated_at: '2026-11-14T10:00:00Z' }] }))
    mountSpecs('/specs/S-1')
    const link = await screen.findByRole('link', { name: 'Started session impl-1' })
    expect(link.getAttribute('href')).toBe('/sessions/s-3')
  })

  test('Approve patches the status with the spec version', async () => {
    mountSpecs('/specs/S-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(api.patchSpec).toHaveBeenCalledWith('S-1', { version: 2, status: 'approved' })
  })

  test('Archive patches archived', async () => {
    mountSpecs('/specs/S-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }))
    expect(api.patchSpec).toHaveBeenCalledWith('S-1', { version: 2, status: 'archived' })
  })

  test('a blocked spec reads was in_progress', async () => {
    api.getSpec.mockResolvedValue(full({ status: 'blocked', previous_status: 'in_progress', open_questions: 1, pending_approvals: 0 }))
    mountSpecs('/specs/S-1')
    expect(await screen.findByText('blocked (was in_progress: 1 open question, 0 pending approvals)')).toBeTruthy()
  })

  test('an in_progress spec shows Request changes and no Approve', async () => {
    api.getSpec.mockResolvedValue(full({ status: 'in_progress' }))
    mountSpecs('/specs/S-1')
    expect(await screen.findByText('in_progress')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Request changes' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  test('Request changes posts a comment then sets draft', async () => {
    mountSpecs('/specs/S-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Request changes' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'What should change' }), 'split it')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(api.patchSpec).toHaveBeenCalledWith('S-1', { version: 2, status: 'draft' }))
    expect(api.createComment).toHaveBeenCalledWith('S-1', { body: 'split it' })
    expect(api.createComment.mock.invocationCallOrder[0]).toBeLessThan(api.patchSpec.mock.invocationCallOrder[0])
  })

  test('retrying Request changes after a failed PATCH does not post the comment twice', async () => {
    api.patchSpec.mockRejectedValueOnce(new Error('boom'))
    mountSpecs('/specs/S-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Request changes' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'What should change' }), 'split it')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByText(/boom/)
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(api.patchSpec).toHaveBeenCalledTimes(2))
    expect(api.createComment).toHaveBeenCalledTimes(1)
  })

  test('a PATCH 412 reloads with a notice', async () => {
    api.patchSpec.mockRejectedValue(new ApiError(412, 'stale_version', 'changed', { current_version: 3 }))
    mountSpecs('/specs/S-1')
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText(/changed since you opened it/)).toBeTruthy()
    expect(api.getSpec.mock.calls.length).toBeGreaterThan(1)
  })

  test('spec_changed for this key refetches, for another key does not, reset refetches', async () => {
    mountSpecs('/specs/S-1')
    await screen.findByText('Task plans')
    const n = () => api.getSpec.mock.calls.length
    const before = n()
    stream.opts?.onEvent({ key: 'S-9' }, { type: 'spec_changed', id: '1' })
    await new Promise((r) => setTimeout(r, 20))
    expect(n()).toBe(before)
    stream.opts?.onEvent({ key: 'S-1' }, { type: 'spec_changed', id: '2' })
    await waitFor(() => expect(n()).toBeGreaterThan(before))
    const mid = n()
    stream.opts?.onEvent({}, { type: 'reset', id: '3' })
    await waitFor(() => expect(n()).toBeGreaterThan(mid))
  })

  test('a deleted event shows the deleted message', async () => {
    mountSpecs('/specs/S-1')
    await screen.findByText('Task plans')
    stream.opts?.onEvent({ key: 'S-1', deleted: true }, { type: 'spec_changed', id: '4' })
    expect(await screen.findByText('This spec was deleted')).toBeTruthy()
  })

  test('404 shows not found', async () => {
    api.getSpec.mockRejectedValue(new ApiError(404, 'not_found', 'gone'))
    mountSpecs('/specs/S-1')
    expect(await screen.findByText('Spec S-1 not found')).toBeTruthy()
  })
})

describe('spec page documents table', () => {
  test('on a wide screen it is a table with the columns in order', async () => {
    mountSpecs('/specs/S-1')
    await screen.findByText('Task plans')
    const table = await screen.findByRole('table', { name: 'Documents' })
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Path', 'Version', 'Size', 'Updated'])
  })

  test('on a phone each document is a card with version, size and updated time', async () => {
    setViewport(375, { coarse: true })
    mountSpecs('/specs/S-1')
    const card = await screen.findByRole('article', { name: 'Document research/topic.md' })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    const c = within(card)
    expect(c.getByRole('link', { name: 'research/topic.md' })).toBeTruthy()
    for (const label of ['Version', 'Size', 'Updated']) expect(c.getByText(label, { selector: 'dt' })).toBeTruthy()
    expect(c.getByText('v1')).toBeTruthy()
    expect(c.getByText('9 B')).toBeTruthy()
  })
})
