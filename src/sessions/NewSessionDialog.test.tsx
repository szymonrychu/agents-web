// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { SessionView, PresetView } from '../api/client'
import { theme } from '../theme'
import { MAX_SLUG } from './sessionSpecForm'
import { NewSessionDialog } from './NewSessionDialog'

const ctx = vi.hoisted(() => ({ project: null as string | null, projects: [] as { slug: string; name: string }[] }))
vi.mock('../projects/ProjectContext', () => ({ useProject: () => ({ ...ctx, setProject: () => {} }) }))
const api = vi.hoisted(() => ({ listPresets: vi.fn(), createSession: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...api }))

const preset = (id: string, name: string, is_default = false): PresetView => ({ created_at: '2026-01-01T00:00:00Z', extra_projects: [], id, is_default, labels: [], name, privileged: [], project: 'default', spec: {}, superleader_manageable: false, updated_at: '2026-01-01T00:00:00Z', vault_reattach: [] })
const PRESETS = [preset('p-big', 'Big box'), preset('p-def', 'Default', true), preset('p-small', 'Small')]
const created = { id: 'c-1', slug: 'default' } as SessionView

const wrap = (el: React.ReactElement) => render(<ThemeProvider theme={theme}>{el}</ThemeProvider>)
const create = () => screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement
const slug = () => screen.getByLabelText('Slug') as HTMLInputElement
const presetSelect = () => screen.getByRole('combobox', { name: 'Preset' })

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
  api.listPresets.mockResolvedValue(PRESETS)
})
afterEach(cleanup)

describe('NewSessionDialog', () => {
  test('preselects_default_and_only_preset_and_slug', async () => {
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    expect(api.listPresets).toHaveBeenCalledTimes(1)
    await userEvent.click(presetSelect())
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Big box', 'Default', 'Small'])
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    expect(screen.getByText(/generated from the preset name/i)).toBeTruthy()
    const dialog = screen.getByRole('dialog', { name: 'New session' })
    expect(within(dialog).getByRole('heading', { name: 'New session' })).toBeTruthy()
    const outside = (el: HTMLElement) => !el.closest('fieldset')
    expect([...within(dialog).getAllByRole('textbox'), ...within(dialog).getAllByRole('combobox')].filter(outside).length).toBe(3)
    expect(slug().value).toBe('')
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', 'Create'])
  })

  test('sends_preset_id_and_optional_slug', async () => {
    api.createSession.mockResolvedValue(created)
    const onCreated = vi.fn()
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={onCreated} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.click(create())
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created))
    expect(api.createSession).toHaveBeenLastCalledWith({ preset_id: 'p-def', project: 'default' })

    await userEvent.click(presetSelect())
    await userEvent.click(screen.getByRole('option', { name: 'Small' }))
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    await userEvent.click(slug())
    await userEvent.paste('my-slug')
    await userEvent.click(create())
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(2))
    expect(api.createSession).toHaveBeenLastCalledWith({ preset_id: 'p-small', project: 'default', slug: 'my-slug' })
  })

  test('project_follows_the_chosen_preset_and_is_sent', async () => {
    ctx.projects = [{ slug: 'default', name: 'Default' }, { slug: 'infra', name: 'Infra' }]
    api.listPresets.mockResolvedValue([preset('p-def', 'Default', true), { ...preset('p-infra', 'Infra box'), project: 'infra' }])
    api.createSession.mockResolvedValue(created)
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    const projectSelect = () => screen.getByRole('combobox', { name: 'Project' })
    await waitFor(() => expect(projectSelect().textContent).toBe('Default'))
    await userEvent.click(presetSelect())
    await userEvent.click(screen.getByRole('option', { name: 'Infra box' }))
    await waitFor(() => expect(projectSelect().textContent).toBe('Infra'))
    await userEvent.click(create())
    await waitFor(() => expect(api.createSession).toHaveBeenCalledWith({ preset_id: 'p-infra', project: 'infra' }))
    ctx.projects = []
  })

  test('shows_project_archived_refusal', async () => {
    api.createSession.mockRejectedValue(new ApiError(422, 'project_archived', 'project "old" is archived'))
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.click(create())
    expect((await screen.findByRole('alert')).textContent).toContain('project "old" is archived')
  })

  test('shows_server_error_and_blocks_long_slug', async () => {
    api.createSession.mockRejectedValue(new ApiError(422, 'invalid_spec', 'preset "Default": replicas exceeds the cap'))
    const onCreated = vi.fn()
    const onClose = vi.fn()
    wrap(<NewSessionDialog open onClose={onClose} onCreated={onCreated} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.click(create())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('preset "Default": replicas exceeds the cap')
    expect(onCreated).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(create().disabled).toBe(false)

    await userEvent.click(slug())
    await userEvent.paste('a'.repeat(MAX_SLUG + 1))
    expect(create().disabled).toBe(true)
    expect(screen.getByText(`Slug must be at most ${MAX_SLUG} characters`)).toBeTruthy()
    await userEvent.clear(slug())
    await userEvent.paste('a'.repeat(MAX_SLUG))
    expect(create().disabled).toBe(false)
  })

  test('shows_usage_quota_refusal_message', async () => {
    const text = 'usage quota reached: seven_day at 83% (limit 80%)'
    api.createSession.mockRejectedValue(new ApiError(409, 'usage_quota', text))
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.click(create())
    expect((await screen.findByRole('alert')).textContent).toContain(text)
    expect(create().disabled).toBe(false)
  })

  test('shows_usage_soft_quota_refusal_message', async () => {
    const text = 'usage soft limit reached: seven_day at 83% (soft limit 80%)'
    api.createSession.mockRejectedValue(new ApiError(409, 'usage_soft_quota', text))
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.click(create())
    expect((await screen.findByRole('alert')).textContent).toContain(text)
  })

  test('shows_preset_list_load_error', async () => {
    api.listPresets.mockRejectedValue(new ApiError(500, 'boom', 'cannot list presets'))
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    expect((await screen.findByRole('alert')).textContent).toContain('cannot list presets')
    expect(create().disabled).toBe(true)
  })

  test('questions chosen in the dialog is sent in the create body overrides', async () => {
    api.createSession.mockResolvedValue(created)
    const onCreated = vi.fn()
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={onCreated} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.click(screen.getByLabelText('Questions'))
    await userEvent.click(screen.getByRole('option', { name: 'chat' }))
    await userEvent.click(create())
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
    expect(api.createSession).toHaveBeenLastCalledWith({ preset_id: 'p-def', project: 'default', overrides: { questions: 'chat' } })
  })

  test('manual overrides go in the request body only when set, with the preset value as placeholder', async () => {
    api.listPresets.mockResolvedValue([{ ...preset('p-def', 'Default', true), spec: { model: 'opus' } }])
    api.createSession.mockResolvedValue(created)
    const onCreated = vi.fn()
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={onCreated} />)
    await waitFor(() => expect((screen.getByLabelText('Model') as HTMLInputElement).placeholder).toBe('opus'))
    await userEvent.click(create())
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
    expect(api.createSession).toHaveBeenLastCalledWith({ preset_id: 'p-def', project: 'default' })
    await userEvent.type(screen.getByLabelText('Model'), 'sonnet')
    await userEvent.type(screen.getByLabelText('Replicas'), '3')
    await userEvent.click(create())
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(2))
    expect(api.createSession).toHaveBeenLastCalledWith({ preset_id: 'p-def', project: 'default', overrides: { model: 'sonnet', replicas: 3 } })
  })

  test.each([
    ['overrides_replicas_above_max', 'Replicas'],
    ['override_not_tighter', 'Max replicas'],
  ])('%s from the server is shown on the field and the dialog stays open', async (code, label) => {
    const fields = code === 'override_not_tighter' ? ['max_replicas'] : []
    api.createSession.mockRejectedValue(new ApiError(code === 'override_not_tighter' ? 403 : 422, code, 'refused here', { fields }))
    const onCreated = vi.fn()
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={onCreated} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.type(screen.getByLabelText(label), '9')
    await userEvent.click(create())
    const field = await screen.findByText(new RegExp(`${code}: refused here`))
    expect(field.closest('.MuiFormControl-root')?.querySelector('label')?.textContent).toBe(label)
    expect(onCreated).not.toHaveBeenCalled()
  })

  test('a refusal naming a field the editor does not show goes to the general alert', async () => {
    api.createSession.mockRejectedValue(new ApiError(422, 'override_field_not_allowed', 'not overridable here: wrapper', { fields: ['wrapper'] }))
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.type(screen.getByLabelText('Model'), 'x')
    await userEvent.click(create())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/override_field_not_allowed: not overridable here: wrapper/)
  })

  test('overrides_replicas_above_max lands on the replica fields that were set', async () => {
    api.createSession.mockRejectedValue(new ApiError(422, 'overrides_replicas_above_max', 'replicas 5 exceeds 2'))
    wrap(<NewSessionDialog open onClose={vi.fn()} onCreated={vi.fn()} />)
    await waitFor(() => expect(presetSelect().textContent).toBe('Default'))
    await userEvent.type(screen.getByLabelText('Max replicas'), '2')
    await userEvent.click(create())
    const field = await screen.findByText(/overrides_replicas_above_max/)
    expect(field.closest('.MuiFormControl-root')?.querySelector('label')?.textContent).toBe('Max replicas')
  })
})
