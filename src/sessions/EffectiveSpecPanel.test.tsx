// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test } from 'vitest'
import type { SessionView } from '../api/client'
import { theme } from '../theme'
import { EffectiveSpecPanel } from './EffectiveSpecPanel'

const view = (spec: object, overrides: object | null): SessionView => ({ slug: 'alpha', spec, overrides }) as unknown as SessionView
const show = (s: SessionView) => render(<ThemeProvider theme={theme}><EffectiveSpecPanel open session={s} onClose={() => {}} /></ThemeProvider>)
const field = (key: string) => within(screen.getByTestId(`spec-${key}`))

afterEach(cleanup)

describe('EffectiveSpecPanel', () => {
  test('shows each overridden field with its origin and the rest as preset', () => {
    show(view(
      { replicas: 3, max_replicas: 5, model: 'opus', effort: 'high', usage_quota: { five_hour_pct: 40 }, resources: { requests: { cpu: '1' }, limits: { memory: '2Gi' } }, start_prompt: 'hi' },
      { model: { value: 'opus', origin: 'manual' }, replicas: { value: 3, origin: 'entrypoint:chat:room-7' }, usage_quota: { value: { five_hour_pct: 40 }, origin: 'entrypoint:cron:sched-1' } },
    ))
    expect(field('model').getByText('manual')).toBeTruthy()
    expect(field('replicas').getByText('entrypoint: chat room room-7')).toBeTruthy()
    expect(field('usage_quota').getByText('entrypoint: schedule sched-1')).toBeTruthy()
    expect(field('usage_quota').getByText(/40%/)).toBeTruthy()
    expect(field('effort').getByText('preset')).toBeTruthy()
    expect(field('effort').getByText('high')).toBeTruthy()
    expect(field('resources').getByText('requests cpu 1; limits memory 2Gi')).toBeTruthy()
  })

  test('a session without overrides shows every field as preset', () => {
    show(view({ replicas: 1, model: 'sonnet' }, null))
    expect(screen.getAllByText('preset')).toHaveLength(8)
  })

  test('a long start prompt is collapsed until expanded', async () => {
    const prompt = 'x'.repeat(300)
    show(view({ start_prompt: prompt }, null))
    expect(screen.queryByText(prompt)).toBeNull()
    await userEvent.click(field('start_prompt').getByRole('button', { name: 'Show more' }))
    expect(screen.getByText(prompt)).toBeTruthy()
  })
})
