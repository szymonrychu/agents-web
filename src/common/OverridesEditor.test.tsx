// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { theme } from '../theme'
import { OverridesEditor } from './OverridesEditor'
import type { Overrides } from './overrides'

afterEach(cleanup)

const mount = (value: Overrides | null = null, spec: Record<string, unknown> | null = null) => {
  const onChange = vi.fn()
  render(<ThemeProvider theme={theme}><OverridesEditor value={value} presetSpec={spec} onChange={onChange} /></ThemeProvider>)
  return { onChange, last: () => onChange.mock.calls.at(-1) as [Overrides | null, boolean] }
}
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement

test('blank fields are omitted and set fields are sent as typed values', async () => {
  const { last } = mount()
  const u = userEvent.setup()
  await u.type(input('Model'), 'sonnet')
  expect(last()).toEqual([{ model: 'sonnet' }, true])
  await u.type(input('Max replicas'), '4')
  await u.type(input('Weekly soft limit %'), '50')
  await u.type(input('Memory limit'), '4Gi')
  expect(last()[0]).toEqual({
    model: 'sonnet', max_replicas: 4, usage_quota: { seven_day_soft_pct: 50 }, resources: { requests: {}, limits: { memory: '4Gi' } },
  })
  await u.clear(input('Model'))
  await u.clear(input('Max replicas'))
  await u.clear(input('Weekly soft limit %'))
  await u.clear(input('Memory limit'))
  expect(last()).toEqual([null, true])
})

test('the no start prompt toggle sends an empty string and blank leaves the prompt inherited', async () => {
  const { last } = mount()
  const u = userEvent.setup()
  await u.type(input('Start prompt'), 'hello')
  expect(last()[0]).toEqual({ start_prompt: 'hello' })
  await u.click(screen.getByLabelText('No start prompt'))
  expect(last()[0]).toEqual({ start_prompt: '' })
  expect(input('Start prompt').disabled).toBe(true)
  await u.click(screen.getByLabelText('No start prompt'))
  await u.clear(input('Start prompt'))
  expect(last()[0]).toBeNull()
})

test('stored overrides fill the fields and the preset values are the placeholders', () => {
  const stored: Overrides = { replicas: 2, start_prompt: '', start_prompt_append: 'then tidy', usage_quota: { five_hour_pct: 40 }, resources: { requests: { cpu: '1' }, limits: {} } }
  mount(stored, { model: 'opus', max_replicas: 5, start_prompt: 'Base prompt', resources: { limits: { memory: '8Gi' } } })
  expect(input('Replicas').value).toBe('2')
  expect(input('Start prompt append').value).toBe('then tidy')
  expect((screen.getByLabelText('No start prompt') as HTMLInputElement).checked).toBe(true)
  expect(input('5-hour quota percent').value).toBe('40')
  expect(input('CPU request').value).toBe('1')
  expect(input('Model').placeholder).toBe('opus')
  expect(input('Max replicas').placeholder).toBe('5')
  expect(input('Start prompt').placeholder).toBe('Base prompt')
  expect(input('Memory limit').placeholder).toBe('8Gi')
})

test('a malformed number is reported invalid and shows a field error', async () => {
  const { last } = mount()
  await userEvent.setup().type(input('Replicas'), 'two')
  expect(last()[1]).toBe(false)
  expect(screen.getByText(/Replicas must be a whole number/)).toBeTruthy()
})
