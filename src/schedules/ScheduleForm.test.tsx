// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { EditorView } from '@codemirror/view'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError } from '../api/client'
import { theme } from '../theme'
import type { ScheduleView } from './api'
import { ScheduleForm } from './ScheduleForm'

const api = vi.hoisted(() => ({ previewSchedule: vi.fn(), createSchedule: vi.fn(), updateSchedule: vi.fn(), listSchedules: vi.fn() }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
const client = vi.hoisted(() => ({ listPresets: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...client }))

const FIRES = ['2026-10-27T06:00:00Z', '2026-10-28T06:00:00Z', '2026-10-29T06:00:00Z']
const sched = (over: Partial<ScheduleView> = {}): ScheduleView =>
  ({
    id: 's1', name: 'nightly', cron: '0 6 * * *', timezone: 'Europe/London', preset_id: 'p2', prompt: 'Run {{ schedule_name }}',
    enabled: false, next_fires: [], last_run: null, created_at: '2026-10-25T10:00:00Z', updated_at: '2026-10-25T10:00:00Z', ...over,
  }) as ScheduleView
const apiError = (status: number, code: string, message: string) => new ApiError(status, code, message)

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset())
  client.listPresets.mockReset()
  client.listPresets.mockResolvedValue([
    { id: 'p1', name: 'Default preset', is_default: true },
    { id: 'p2', name: 'Other preset', is_default: false },
  ])
  api.previewSchedule.mockResolvedValue({ next_fires: FIRES })
  api.listSchedules.mockResolvedValue([sched(), sched({ id: 's2', name: 'pill' }), sched({ id: 's3', name: 'report' })])
})
afterEach(cleanup)

const rangeOriginal = { rects: Range.prototype.getClientRects, box: Range.prototype.getBoundingClientRect }
beforeAll(() => {
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
})
afterAll(() => {
  Range.prototype.getClientRects = rangeOriginal.rects
  Range.prototype.getBoundingClientRect = rangeOriginal.box
})

/** Replaces the prompt in the (lazy) code editor. */
const setPrompt = async (text: string) => {
  const view = await waitFor(() => {
    const v = EditorView.findFromDOM(screen.getByTestId('file-editor'))
    if (!v) throw new Error('editor not ready')
    return v
  })
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
}

const mount = (schedule?: ScheduleView) => {
  const onSaved = vi.fn()
  const onCancel = vi.fn()
  render(<ThemeProvider theme={theme}><ScheduleForm schedule={schedule} onSaved={onSaved} onCancel={onCancel} /></ThemeProvider>)
  return { onSaved, onCancel }
}
const pickPreset = async (u: ReturnType<typeof userEvent.setup>, name: string) => {
  await u.click(await screen.findByRole('combobox', { name: 'Preset' }))
  await u.click(await screen.findByRole('option', { name: new RegExp(name) }))
}
const fill = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.type(screen.getByLabelText('Name'), 'nightly')
  await u.type(screen.getByLabelText('Cron'), '0 6 * * *')
  await pickPreset(u, 'Default preset')
  await setPrompt('Do it')
}

describe('defaults', () => {
  test('defaults timezone to Europe/Warsaw, loads presets and hints the placeholders', async () => {
    mount()
    expect(screen.getByRole('combobox', { name: 'Timezone' }).textContent).toBe('Europe/Warsaw')
    for (const v of ['schedule_name', 'fired_at', 'preset', 'now']) expect(screen.getByText(new RegExp(`\\{\\{ ${v} \\}\\}`))).toBeTruthy()
    expect(screen.getByText(/5 fields/)).toBeTruthy()
    await userEvent.setup().click(await screen.findByRole('combobox', { name: 'Preset' }))
    expect(await screen.findByRole('option', { name: /Other preset/ })).toBeTruthy()
    expect(client.listPresets).toHaveBeenCalled()
    expect((screen.getByLabelText('Enabled') as HTMLInputElement).checked).toBe(true)
  })

  test('defaults: falls back to a short zone list when Intl.supportedValuesOf is missing', async () => {
    const orig = Intl.supportedValuesOf
    // @ts-expect-error simulating a runtime without the API
    Intl.supportedValuesOf = undefined
    try {
      mount()
      expect(screen.getByRole('combobox', { name: 'Timezone' }).textContent).toBe('Europe/Warsaw')
      await userEvent.setup().click(screen.getByRole('combobox', { name: 'Timezone' }))
      expect(await screen.findByRole('option', { name: 'UTC' })).toBeTruthy()
    } finally {
      Intl.supportedValuesOf = orig
    }
  })

  test('defaults come from the schedule when editing', async () => {
    mount(sched())
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('nightly')
    expect((screen.getByLabelText('Cron') as HTMLInputElement).value).toBe('0 6 * * *')
    expect(screen.getByRole('combobox', { name: 'Timezone' }).textContent).toBe('Europe/London')
    expect((screen.getByLabelText('Enabled') as HTMLInputElement).checked).toBe(false)
  })
})

describe('preview', () => {
  test('preview lists the next 3 fire times in the chosen zone, debounced', async () => {
    const u = userEvent.setup()
    mount()
    await u.type(screen.getByLabelText('Cron'), '0 6 * * *')
    expect(await screen.findByText(/2026-10-27 07:00/)).toBeTruthy()
    expect(screen.getByText(/2026-10-28 07:00/)).toBeTruthy()
    expect(screen.getByText(/2026-10-29 07:00/)).toBeTruthy()
    expect(api.previewSchedule).toHaveBeenCalledTimes(1)
    expect(api.previewSchedule).toHaveBeenCalledWith({ cron: '0 6 * * *', timezone: 'Europe/Warsaw' })
  })

  test('preview re-runs on timezone change', async () => {
    const u = userEvent.setup()
    mount(sched())
    expect(await screen.findByText(/2026-10-27 06:00/)).toBeTruthy()
    await u.click(screen.getByRole('combobox', { name: 'Timezone' }))
    await u.click(await screen.findByRole('option', { name: 'Europe/Paris' }))
    await waitFor(() => expect(api.previewSchedule).toHaveBeenLastCalledWith({ cron: '0 6 * * *', timezone: 'Europe/Paris' }))
  })

  test('preview shows the reason of an invalid cron under the cron field', async () => {
    api.previewSchedule.mockRejectedValue(apiError(422, 'invalid_cron', 'cron must have 5 fields'))
    const u = userEvent.setup()
    mount()
    await u.type(screen.getByLabelText('Cron'), 'nope')
    expect(await screen.findByText(/cron must have 5 fields/)).toBeTruthy()
    expect(screen.getByLabelText('Cron').getAttribute('aria-invalid')).toBe('true')
    expect(screen.queryByText(/2026-10-27/)).toBeNull()
  })

  test('preview shows an invalid timezone reason under the timezone field', async () => {
    api.previewSchedule.mockRejectedValue(apiError(422, 'invalid_timezone', 'unknown timezone'))
    mount(sched())
    expect(await screen.findByText(/unknown timezone/)).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Timezone' }).getAttribute('aria-invalid')).toBe('true')
  })

  test('preview is not called for an empty cron', async () => {
    mount()
    await new Promise((r) => setTimeout(r, 400))
    expect(api.previewSchedule).not.toHaveBeenCalled()
  })
})

describe('prompt preview', () => {
  test('previews the prompt with the cron, timezone, preset and name, and shows the rendered text and variables', async () => {
    api.previewSchedule.mockResolvedValue({ next_fires: FIRES, rendered: 'Run nightly at 2026-10-27', variables: ['schedule_name', 'fired_at'] })
    const u = userEvent.setup()
    mount(sched({ prompt: 'Run {{ schedule_name }}' }))
    await u.click(screen.getByRole('button', { name: 'Preview prompt' }))
    expect((await screen.findByTestId('template-rendered')).textContent).toBe('Run nightly at 2026-10-27')
    expect(screen.getByText('fired_at')).toBeTruthy()
    expect(api.previewSchedule).toHaveBeenCalledWith({
      cron: '0 6 * * *', timezone: 'Europe/London', preset_id: 'p2', schedule_name: 'nightly', prompt: 'Run {{ schedule_name }}',
    })
  })

  test('an invalid_prompt rejection shows its line and message in the editor', async () => {
    api.previewSchedule.mockImplementation(async (body: { prompt?: string }) => {
      if (body.prompt !== undefined) throw apiError(422, 'invalid_prompt', 'line 2: unexpected end of template')
      return { next_fires: FIRES }
    })
    const u = userEvent.setup()
    mount(sched({ prompt: 'a\n{{ x' }))
    await u.click(screen.getByRole('button', { name: 'Preview prompt' }))
    expect((await screen.findByRole('alert')).textContent).toContain('line 2: unexpected end of template')
    expect(screen.queryByTestId('template-rendered')).toBeNull()
  })

  test('the cron-only preview carries no prompt', async () => {
    mount(sched())
    await waitFor(() => expect(api.previewSchedule).toHaveBeenCalledWith({ cron: '0 6 * * *', timezone: 'Europe/London' }))
  })
})

describe('save', () => {
  test('save creates the schedule and reports it', async () => {
    const saved = sched({ id: 'new' })
    api.createSchedule.mockResolvedValue(saved)
    const u = userEvent.setup()
    const { onSaved } = mount()
    await fill(u)
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
    expect(api.createSchedule).toHaveBeenCalledWith({
      name: 'nightly', cron: '0 6 * * *', timezone: 'Europe/Warsaw', preset_id: 'p1', prompt: 'Do it', enabled: true, then_schedule_ids: [],
    })
    expect(api.updateSchedule).not.toHaveBeenCalled()
  })

  test('save updates an existing schedule and reports it', async () => {
    const saved = sched({ prompt: 'changed' })
    api.updateSchedule.mockResolvedValue(saved)
    const u = userEvent.setup()
    const { onSaved } = mount(sched())
    await setPrompt('changed')
    await u.click(screen.getByLabelText('Enabled'))
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
    expect(api.updateSchedule).toHaveBeenCalledWith('s1', {
      name: 'nightly', cron: '0 6 * * *', timezone: 'Europe/London', preset_id: 'p2', prompt: 'changed', enabled: true, then_schedule_ids: [],
    })
    expect(api.createSchedule).not.toHaveBeenCalled()
  })

  test('save is disabled until name, cron, preset and prompt are set, and cancel reports', async () => {
    const u = userEvent.setup()
    const { onCancel } = mount()
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    await u.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('errors', () => {
  const attempt = async (e: unknown) => {
    api.createSchedule.mockRejectedValue(e)
    const u = userEvent.setup()
    const { onSaved } = mount()
    await fill(u)
    await u.click(screen.getByRole('button', { name: 'Save' }))
    return onSaved
  }

  test('errors: 409 conflict lands on the name field', async () => {
    const onSaved = await attempt(apiError(409, 'conflict', 'name already taken'))
    const msg = await screen.findByText(/name already taken/)
    expect(msg.id).toBe(screen.getByLabelText('Name').getAttribute('aria-describedby'))
    expect(onSaved).not.toHaveBeenCalled()
  })

  test('errors: invalid_cron lands on the cron field', async () => {
    await attempt(apiError(422, 'invalid_cron', 'bad cron value'))
    const msg = await screen.findByText(/bad cron value/)
    expect(msg.id).toBe(screen.getByLabelText('Cron').getAttribute('aria-describedby'))
  })

  test('errors: invalid_timezone lands on the timezone field', async () => {
    await attempt(apiError(422, 'invalid_timezone', 'bad zone value'))
    expect(await screen.findByText(/bad zone value/)).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Timezone' }).getAttribute('aria-invalid')).toBe('true')
  })

  test('errors: unknown_preset lands on the preset field', async () => {
    await attempt(apiError(422, 'unknown_preset', 'no such preset'))
    expect(await screen.findByText(/no such preset/)).toBeTruthy()
  })

  test('errors: invalid_prompt on save shows under the prompt', async () => {
    await attempt(apiError(422, 'invalid_prompt', 'line 1: unexpected end of template'))
    expect(await screen.findByText(/line 1: unexpected end of template/)).toBeTruthy()
  })

  test('errors: other failures show as a form error', async () => {
    await attempt(apiError(503, 'orchestrator_unavailable', 'cannot reach orchestrator'))
    expect(await screen.findByText(/orchestrator_unavailable: cannot reach orchestrator/)).toBeTruthy()
  })

  test('errors: editing a field clears its server error', async () => {
    await attempt(apiError(409, 'conflict', 'name already taken'))
    await screen.findByText(/name already taken/)
    await userEvent.setup().type(screen.getByLabelText('Name'), 'x')
    expect(screen.queryByText(/name already taken/)).toBeNull()
  })
})

describe('chain targets', () => {
  const thenRun = () => screen.findByRole('combobox', { name: 'Then run' })
  const pick = async (u: ReturnType<typeof userEvent.setup>, name: string) => {
    await u.click(await thenRun())
    await u.click(await screen.findByRole('option', { name }))
  }

  test('sends the selected ids in the order picked and explains the semantics', async () => {
    api.createSchedule.mockResolvedValue(sched({ id: 'new' }))
    const u = userEvent.setup()
    mount()
    await fill(u)
    await pick(u, 'report')
    await pick(u, 'pill')
    expect(screen.getByText(/Each runs once when a session of this schedule finishes after a handled run\. A disabled schedule still runs when chained\./)).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.createSchedule).toHaveBeenCalled())
    expect(api.createSchedule.mock.calls[0][0].then_schedule_ids).toEqual(['s3', 's2'])
  })

  test('excludes the schedule itself from the options', async () => {
    const u = userEvent.setup()
    mount(sched())
    await u.click(await thenRun())
    expect(await screen.findByRole('option', { name: 'pill' })).toBeTruthy()
    expect(screen.queryByRole('option', { name: 'nightly' })).toBeNull()
  })

  test('shows the current targets when editing and sends [] once they are cleared', async () => {
    api.updateSchedule.mockResolvedValue(sched())
    const u = userEvent.setup()
    mount(sched({ then_schedule_ids: ['s2'] }))
    expect(await screen.findByText('pill')).toBeTruthy()
    await u.click(await screen.findByTestId('CancelIcon'))
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateSchedule).toHaveBeenCalled())
    expect(api.updateSchedule.mock.calls[0][1].then_schedule_ids).toEqual([])
  })

  test('an untouched edit sends the current list unchanged (PUT replaces)', async () => {
    api.updateSchedule.mockResolvedValue(sched())
    const u = userEvent.setup()
    mount(sched({ then_schedule_ids: ['s2', 's3'] }))
    await screen.findByText('pill')
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateSchedule).toHaveBeenCalled())
    expect(api.updateSchedule.mock.calls[0][1].then_schedule_ids).toEqual(['s2', 's3'])
  })

  test('409 chain_cycle and 422 chain_* errors show through the form error', async () => {
    api.updateSchedule.mockRejectedValueOnce(apiError(409, 'chain_cycle', 'these links would form a cycle'))
    const u = userEvent.setup()
    mount(sched({ then_schedule_ids: ['s2'] }))
    await screen.findByText('pill')
    await u.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/chain_cycle: these links would form a cycle/)).toBeTruthy()
    api.updateSchedule.mockRejectedValueOnce(apiError(422, 'chain_target_unknown', 'schedule x does not exist'))
    await u.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/chain_target_unknown: schedule x does not exist/)).toBeTruthy()
  })
})

describe('overrides', () => {
  const SET = { model: 'sonnet', usage_quota: { five_hour_pct: 40 }, start_prompt: '' }

  test('saves the set overrides, sends none when blank, and reloads them unchanged', async () => {
    api.createSchedule.mockResolvedValue(sched({ id: 'new' }))
    const u = userEvent.setup()
    mount()
    await fill(u)
    await u.type(screen.getByLabelText('Model'), 'sonnet')
    await u.type(screen.getByLabelText('5-hour quota percent'), '40')
    await u.click(screen.getByLabelText('No start prompt'))
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.createSchedule).toHaveBeenCalled())
    expect(api.createSchedule.mock.calls[0][0].session_overrides).toEqual(SET)
    cleanup()
    mount(sched({ session_overrides: SET }))
    expect((screen.getByLabelText('Model') as HTMLInputElement).value).toBe('sonnet')
    expect((screen.getByLabelText('5-hour quota percent') as HTMLInputElement).value).toBe('40')
    expect((screen.getByLabelText('No start prompt') as HTMLInputElement).checked).toBe(true)
    api.updateSchedule.mockResolvedValue(sched())
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateSchedule).toHaveBeenCalled())
    expect(api.updateSchedule.mock.calls[0][1].session_overrides).toEqual(SET)
  })

  test('the preset list is fetched once for the select and the placeholders', async () => {
    mount()
    await waitFor(() => expect(client.listPresets).toHaveBeenCalled())
    expect(client.listPresets).toHaveBeenCalledTimes(1)
  })

  test('blank fields send no session_overrides and the preset value is the placeholder', async () => {
    client.listPresets.mockResolvedValue([{ id: 'p2', name: 'Other preset', is_default: false, spec: { model: 'opus', usage_quota: { five_hour_pct: 80 } } }])
    api.updateSchedule.mockResolvedValue(sched())
    const u = userEvent.setup()
    mount(sched())
    await waitFor(() => expect((screen.getByLabelText('Model') as HTMLInputElement).placeholder).toBe('opus'))
    expect((screen.getByLabelText('5-hour quota percent') as HTMLInputElement).placeholder).toBe('80')
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.updateSchedule).toHaveBeenCalled())
    expect(api.updateSchedule.mock.calls[0][1]).not.toHaveProperty('session_overrides')
  })

  test('a refused override shows on its field and the form stays open', async () => {
    api.createSchedule.mockRejectedValue(new ApiError(403, 'override_not_tighter', 'looser than the preset', { fields: ['usage_quota'] }))
    const u = userEvent.setup()
    mount()
    await fill(u)
    await u.type(screen.getByLabelText('5-hour quota percent'), '99')
    await u.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/override_not_tighter: looser than the preset/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
