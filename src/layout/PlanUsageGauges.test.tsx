// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CurrentView, WindowView } from '../usage/api'
import { theme } from '../theme'
import { PlanUsageGauges } from './PlanUsageGauges'

const api = vi.hoisted(() => ({ getCurrent: vi.fn(), usageEnabled: vi.fn() }))
vi.mock('../usage/api', () => api)

const win = (percent: number, o: Partial<WindowView> = {}): WindowView => ({ percent, resets_at: '2026-11-02T12:00:00Z', observed_at: '2026-11-01T11:58:00Z', stale: false, source: 'statusline', ...o })
const view = (windows: CurrentView['windows']): CurrentView => ({ windows, last_sample: null, last_probe: null })
const Where = () => <span data-testid="where">{useLocation().pathname + useLocation().search}</span>
const mount = (entry = '/') => render(<MemoryRouter initialEntries={[entry]}><ThemeProvider theme={theme}><PlanUsageGauges /><Where /></ThemeProvider></MemoryRouter>)

beforeEach(() => {
  api.usageEnabled.mockReset().mockReturnValue(true)
  api.getCurrent.mockReset().mockResolvedValue(view({ five_hour: win(37), seven_day: win(61) }))
})
afterEach(cleanup)

test('show the percent of each window, with its name and reset time in the tooltip', async () => {
  mount()
  const five = await screen.findByRole('progressbar', { name: '5-hour plan usage 37%' })
  expect(five.getAttribute('aria-valuenow')).toBe('37')
  expect(screen.getByRole('progressbar', { name: 'Weekly plan usage 61%' })).toBeTruthy()
  await userEvent.hover(screen.getByRole('button', { name: 'Weekly plan usage 61%' }))
  expect((await screen.findByRole('tooltip')).textContent).toBe('Weekly: 61%, resets 2026-11-02 12:00 UTC')
})

test.each([
  [false, 'Weekly: 61%, resets 2026-11-02 12:00 UTC'],
  [true, 'Weekly: 61%, resets 2026-11-02 12:00 UTC (stale)'],
])('the tooltip reflects stale=%s', async (stale, text) => {
  api.getCurrent.mockResolvedValue(view({ seven_day: win(61, { stale }) }))
  mount()
  await userEvent.hover(await screen.findByRole('button', { name: 'Weekly plan usage 61%' }))
  expect((await screen.findByRole('tooltip')).textContent).toBe(text)
})

test('a click opens the usage section', async () => {
  mount()
  await userEvent.click(await screen.findByRole('button', { name: '5-hour plan usage 37%' }))
  expect(screen.getByTestId('where').textContent).toBe('/settings/usage')
})

test('a click keeps the selected project', async () => {
  mount('/sessions?project=alpha&view=junk')
  await userEvent.click(await screen.findByRole('button', { name: 'Weekly plan usage 61%' }))
  expect(screen.getByTestId('where').textContent).toBe('/settings/usage?project=alpha')
})

test('the 5-hour gauge is absent when that window is absent', async () => {
  api.getCurrent.mockResolvedValue(view({ seven_day: win(61) }))
  mount()
  await screen.findByRole('progressbar', { name: 'Weekly plan usage 61%' })
  expect(screen.queryByRole('progressbar', { name: /5-hour/ })).toBeNull()
})

test.each([
  ['usage is disabled', false, () => api.usageEnabled.mockReturnValue(false)],
  ['the usage call fails', true, () => api.getCurrent.mockRejectedValue(new Error('down'))],
  ['there is no data', true, () => api.getCurrent.mockResolvedValue(view({}))],
])('shows nothing when %s', async (_name, called, arrange) => {
  arrange()
  mount()
  if (called) await waitFor(() => expect(api.getCurrent).toHaveBeenCalled())
  await act(async () => {})
  expect(screen.queryByRole('progressbar')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})
