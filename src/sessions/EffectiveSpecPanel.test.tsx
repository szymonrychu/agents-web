// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test } from 'vitest'
import type { SessionView } from '../api/client'
import { theme } from '../theme'
import { EffectiveSpecPanel } from './EffectiveSpecPanel'

const view = (spec: object, overrides: object | null, max_replicas: number): SessionView => ({ slug: 'alpha', spec, overrides, max_replicas }) as unknown as SessionView
const show = (s: SessionView) => render(<ThemeProvider theme={theme}><EffectiveSpecPanel open session={s} onClose={() => {}} /></ThemeProvider>)
const field = (key: string) => within(screen.getByTestId(`spec-${key}`))

afterEach(cleanup)

describe('EffectiveSpecPanel', () => {
  test('shows the snapshot value of each field with its origin, even when the override value differs', () => {
    show(view(
      { replicas: 4, max_replicas: null, model: 'opus', effort: 'high', usage_quota: { five_hour_pct: 40, seven_day_pct: 80, seven_day_soft_pct: 60 }, resources: { requests: { cpu: '1' }, limits: { memory: '2Gi' } }, start_prompt: 'hi' },
      { model: { value: 'opus', origin: 'manual' }, replicas: { value: 2, origin: 'entrypoint:chat:room-7' }, usage_quota: { value: { five_hour_pct: 40 }, origin: 'entrypoint:cron:sched-1' } },
      6,
    ))
    expect(field('model').getByText('manual')).toBeTruthy()
    expect(field('replicas').getByText('entrypoint: chat room room-7')).toBeTruthy()
    expect(field('replicas').getByText('4')).toBeTruthy()
    expect(field('replicas').queryByText('2')).toBeNull()
    expect(field('max_replicas').getByText('6')).toBeTruthy()
    expect(field('usage_quota').getByText('entrypoint: schedule sched-1')).toBeTruthy()
    expect(field('usage_quota').getByText('5-hour 40%, Weekly hard 80%, Weekly soft 60%')).toBeTruthy()
    expect(field('effort').getByText('preset')).toBeTruthy()
    expect(field('effort').getByText('high')).toBeTruthy()
    expect(field('resources').getByText('requests cpu 1; limits memory 2Gi')).toBeTruthy()
  })

  test('a session without overrides shows every field as preset, a null quota as the deploy default', () => {
    show(view({ replicas: 1, model: 'sonnet', usage_quota: null }, null, 1))
    expect(screen.getAllByText('preset')).toHaveLength(7)
    expect(field('usage_quota').getByText('deploy default')).toBeTruthy()
  })

  test('an append-only override names the append origin once and keeps the joined prompt', () => {
    show(view({ start_prompt: 'base\n\nextra' }, { start_prompt_append: { value: 'extra', origin: 'manual' } }, 1))
    expect(field('start_prompt').getByText('preset + append (manual)')).toBeTruthy()
    expect(field('start_prompt').getAllByText(/extra/)).toHaveLength(1)
    expect(screen.queryByTestId('spec-start_prompt_append')).toBeNull()
  })

  test('an unknown origin is shown verbatim', () => {
    show(view({ model: 'opus' }, { model: { value: 'opus', origin: 'future:thing' } }, 1))
    expect(field('model').getByText('future:thing')).toBeTruthy()
  })

  test('a long start prompt is collapsed until expanded', async () => {
    const prompt = 'x'.repeat(300)
    show(view({ start_prompt: prompt }, null, 1))
    expect(screen.queryByText(prompt)).toBeNull()
    await userEvent.click(field('start_prompt').getByRole('button', { name: 'Show more' }))
    expect(screen.getByText(prompt)).toBeTruthy()
  })
})
