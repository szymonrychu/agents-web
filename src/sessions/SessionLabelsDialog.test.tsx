// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { act, cleanup, render, screen } from '@testing-library/react'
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
function Live({ onClose = () => {} }: { onClose?: () => void }) {
  const [session, setSession] = useState(start)
  return <ThemeProvider theme={theme}><SessionLabelsDialog session={session} onUpdated={setSession} onClose={onClose} /></ThemeProvider>
}

test('two consecutive edits send a cumulative list', async () => {
  api.setSessionLabels.mockImplementation(async (_id: string, labels: string[]) => ({ ...start, labels }))
  render(<Live />)
  const box = screen.getByRole('combobox', { name: 'Session labels' })
  await userEvent.type(box, 'one{Enter}')
  await userEvent.type(box, 'two{Enter}')
  expect(api.setSessionLabels).toHaveBeenNthCalledWith(1, 'c1', ['mine', 'one'])
  expect(api.setSessionLabels).toHaveBeenNthCalledWith(2, 'c1', ['mine', 'one', 'two'])
})

test('a failed save shows the error and Close closes', async () => {
  api.setSessionLabels.mockRejectedValue(new Error('boom'))
  const onClose = vi.fn()
  render(<Live onClose={onClose} />)
  await userEvent.type(screen.getByRole('combobox', { name: 'Session labels' }), 'x{Enter}')
  expect(await screen.findByText('boom')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalled()
})

test('a second edit while the first save is pending builds on it and a late first response is ignored', async () => {
  let resolveFirst!: (s: SessionView) => void
  api.setSessionLabels.mockReset()
  api.setSessionLabels
    .mockImplementationOnce(() => new Promise<SessionView>((r) => { resolveFirst = r }))
    .mockImplementationOnce(async (_id: string, labels: string[]) => ({ ...start, labels }))
  render(<Live />)
  const box = screen.getByRole('combobox', { name: 'Session labels' })
  await userEvent.type(box, 'one{Enter}')
  await userEvent.type(box, 'two{Enter}')
  expect(api.setSessionLabels).toHaveBeenNthCalledWith(2, 'c1', ['mine', 'one', 'two'])
  await act(async () => resolveFirst({ ...start, labels: ['mine', 'one'] }))
  expect(screen.getByText('two')).toBeTruthy()
  expect(screen.getByText('one')).toBeTruthy()
})
