// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import type { SessionView } from '../api/client'
import { theme } from '../theme'
import { SessionLabelsDialog } from './SessionLabelsDialog'

const api = vi.hoisted(() => ({ setSessionLabels: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...api }))

afterEach(cleanup)

const start = { id: 'c1', slug: 'alpha', labels: ['mine'] } as SessionView

/** Holds the live session like the shell does: the save response replaces it. */
function Live({ onClose = () => {}, onUpdated = () => {} }: { onClose?: () => void; onUpdated?: (s: SessionView) => void }) {
  const [session, setSession] = useState(start)
  return (
    <ThemeProvider theme={theme}>
      <button onClick={() => setSession({ ...start, labels: ['mine', 'stream'] })}>push</button>
      <SessionLabelsDialog session={session} onUpdated={(s) => { setSession(s); onUpdated(s) }} onClose={onClose} />
    </ThemeProvider>
  )
}

test('edits are serialised: the second waits for the first and is cumulative; onUpdated gets each response in order', async () => {
  let resolveFirst!: (s: SessionView) => void
  api.setSessionLabels.mockReset()
  api.setSessionLabels
    .mockImplementationOnce(() => new Promise<SessionView>((r) => { resolveFirst = r }))
    .mockImplementationOnce(async (_id: string, labels: string[]) => ({ ...start, labels }))
  const onUpdated = vi.fn()
  render(<Live onUpdated={onUpdated} />)
  const box = screen.getByRole('combobox', { name: 'Session labels' })
  await userEvent.type(box, 'one{Enter}')
  await userEvent.type(box, 'two{Enter}')
  expect(api.setSessionLabels).toHaveBeenCalledTimes(1)
  expect(screen.getByText('two')).toBeTruthy()
  await act(async () => resolveFirst({ ...start, labels: ['mine', 'one'] }))
  expect(api.setSessionLabels).toHaveBeenCalledTimes(2)
  expect(api.setSessionLabels).toHaveBeenNthCalledWith(2, 'c1', ['mine', 'one', 'two'])
  expect(onUpdated.mock.calls.map((c) => c[0].labels)).toEqual([['mine', 'one'], ['mine', 'one', 'two']])
})

test('while idle a change of the session labels shows in the editor', async () => {
  render(<Live />)
  fireEvent.click(screen.getByRole('button', { name: 'push', hidden: true }))
  expect(screen.getByText('stream')).toBeTruthy()
})

test('a failed save shows the error and Close closes', async () => {
  api.setSessionLabels.mockRejectedValue(new Error('boom'))
  const onClose = vi.fn()
  render(<Live onClose={onClose} />)
  await userEvent.type(screen.getByRole('combobox', { name: 'Session labels' }), 'x{Enter}')
  expect(await screen.findByText('boom')).toBeTruthy()
  expect(screen.getByText('mine')).toBeTruthy()
  expect(screen.queryByText('x')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalled()
})

test('Close while a save is in flight is deferred until the save settles', async () => {
  let resolveSave!: (s: SessionView) => void
  api.setSessionLabels.mockReset()
  api.setSessionLabels.mockImplementationOnce(() => new Promise<SessionView>((r) => { resolveSave = r }))
  const onClose = vi.fn()
  render(<Live onClose={onClose} />)
  await userEvent.type(screen.getByRole('combobox', { name: 'Session labels' }), 'one{Enter}')
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => resolveSave({ ...start, labels: ['mine', 'one'] }))
  expect(onClose).toHaveBeenCalledTimes(1)
})
