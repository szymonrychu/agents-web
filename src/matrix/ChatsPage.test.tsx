// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError } from '../api/client'
import { theme } from '../theme'
import type { MessageView, RoomDetail, RoomView } from './api'
import { ChatsPage } from './ChatsPage'
import { setViewport } from '../test/viewport'

const api = vi.hoisted(() => ({
  getMeta: vi.fn(), listRooms: vi.fn(), getRoom: vi.fn(), setRoomSettings: vi.fn(),
  listRoomMessages: vi.fn(), addRule: vi.fn(), deleteRule: vi.fn(), listRules: vi.fn(), getSettings: vi.fn(),
}))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
const client = vi.hoisted(() => ({ listPresets: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...client }))

const room = (id: string, over: Partial<RoomView> = {}): RoomView => ({
  room_id: id, alias: null, name: `Room ${id}`, kind: 'dm', membership: 'join', encrypted: false, message_request: false,
  member_count: 2, access: { state: 'default', reason: 'default policy', rule_id: null }, preset_id: null, trigger: null,
  pending: { allowed: true, denied_count: 0, denied_senders: [], invited: false, inviter: null, last_denied_at: null, message_request: false },
  effective_preset_id: null, effective_trigger: 'all', overrides: null, overrides_by: null, queued: 0, last_event_at: '2026-10-25T10:00:00Z', session: null, agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false, binding: null, ...over,
})
const detail = (r: RoomView): RoomDetail => ({
  ...r,
  members: [{ user_id: '@fb_1:hs', display_name: 'Alice', facebook_id: '1001', membership: 'join', access: { state: 'allowed', reason: 'rule', rule_id: 4 } }],
})
const msg = (id: string, over: Partial<MessageView> = {}): MessageView => ({
  id, at: '2026-10-25T10:00:00Z', body: `body ${id}`, direction: 'in', reason: null, run_id: null, sender: '@a:hs', sender_name: 'Alice', status: 'handled', ...over,
})

const mount = () => render(<MemoryRouter initialEntries={['/settings/chats']}><ThemeProvider theme={theme}><Routes><Route path="/settings/:section/*" element={<ChatsPage onBack={() => {}} />} /></Routes></ThemeProvider></MemoryRouter>)
const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

let rooms: RoomView[]
beforeEach(() => {
  setViewport(1440)
  vi.useFakeTimers({ shouldAdvanceTime: true })
  for (const f of [...Object.values(api), ...Object.values(client)]) f.mockReset()
  rooms = [
    room('!a', { name: 'Alice DM', kind: 'dm', access: { state: 'allowed', reason: 'rule 4', rule_id: 4 }, session: { id: 'sid-1', slug: 'agent-x', status: 'active' }, queued: 3, message_request: true }),
    room('!b', { name: 'Crew', kind: 'group', encrypted: true, effective_trigger: 'mention' }),
    room('!c', { name: 'Bridge', kind: 'infrastructure' }),
  ]
  api.getMeta.mockResolvedValue({ user_id: '@bot:hs', sync: { healthy: true, last_sync_at: null }, default_policy: 'deny', group_trigger: 'mention', homeserver_url: 'h', rule_kinds: {} })
  api.listRooms.mockImplementation(async (o: { kind?: string; access?: string } = {}) =>
    rooms.filter((r) => (!o.kind || r.kind === o.kind) && (!o.access || r.access.state === o.access)))
  api.getRoom.mockImplementation(async (id: string) => detail(rooms.find((r) => r.room_id === id)!))
  api.listRules.mockResolvedValue({ allow: [], deny: [] })
  api.getSettings.mockResolvedValue({ default_preset_id: null, preamble: null, default_preamble: 'Default' })
  api.listRoomMessages.mockResolvedValue([])
  client.listPresets.mockResolvedValue([{ id: 'p1', name: 'Preset One', is_default: false, project: 'agents' }])
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ChatsPage', () => {
  test('lists rooms with access and session', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mount()
    await flush()
    const row = screen.getByText('Alice DM').closest('tr')!
    expect(within(row).getByText('DM')).toBeTruthy()
    expect(within(row).getByText('Message request')).toBeTruthy()
    expect(within(row).getByText(/allowed/)).toBeTruthy()
    expect(within(row).getByText('3')).toBeTruthy()
    expect(within(row).getByRole('link', { name: 'agent-x' }).getAttribute('href')).toBe('/sessions/sid-1')
    const crew = screen.getByText('Crew').closest('tr')!
    expect(within(crew).getByText('Group')).toBeTruthy()
    expect(within(crew).getByText('Encrypted')).toBeTruthy()
    expect(within(crew).getByText(/default/)).toBeTruthy()
    expect(within(screen.getByText('Bridge').closest('tr')!).getByText('Infrastructure')).toBeTruthy()

    await user.click(screen.getByRole('combobox', { name: 'Kind' }))
    await user.click(screen.getByRole('option', { name: 'Group' }))
    await flush()
    expect(api.listRooms).toHaveBeenLastCalledWith({ kind: 'group', access: undefined })
    expect(screen.queryByText('Alice DM')).toBeNull()
    await user.click(screen.getByRole('combobox', { name: 'Access' }))
    await user.click(screen.getByRole('option', { name: 'denied' }))
    await flush()
    expect(api.listRooms).toHaveBeenLastCalledWith({ kind: 'group', access: 'denied' })
  })

  test('shows the project of the effective preset, "-" without one', async () => {
    rooms = [
      room('!a', { name: 'Alice DM', preset_id: 'p1', effective_preset_id: 'p1' }),
      room('!b', { name: 'Crew', preset_id: null, effective_preset_id: 'p2' }),
      room('!c', { name: 'Bridge' }),
    ]
    client.listPresets.mockResolvedValue([
      { id: 'p1', name: 'Preset One', is_default: false, project: 'agents' },
      { id: 'p2', name: 'Preset Two', is_default: false, project: 'platform' },
    ])
    mount()
    await flush()
    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeTruthy()
    expect(within(screen.getByText('Alice DM').closest('tr')!).getByText('agents')).toBeTruthy()
    expect(within(screen.getByText('Crew').closest('tr')!).getByText('platform')).toBeTruthy()
    expect(within(screen.getByText('Bridge').closest('tr')!).queryByText('agents')).toBeNull()
  })

  test('saves room settings', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.setRoomSettings.mockRejectedValueOnce(Object.assign(new Error('bad preset'), { code: 'validation_error' }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText('Alice')).toBeTruthy()
    expect(within(drawer).getByText('@fb_1:hs')).toBeTruthy()
    expect(within(drawer).getByText('1001')).toBeTruthy()
    await user.click(within(drawer).getByRole('combobox', { name: 'Preset' }))
    await user.click(screen.getByRole('option', { name: /Preset One/ }))
    await user.click(within(drawer).getByRole('combobox', { name: 'Trigger' }))
    await user.click(screen.getByRole('option', { name: 'Only when mentioned' }))
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenCalledWith('!a', { preset_id: 'p1', trigger: 'mention', agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false })
    expect(within(drawer).getByText(/validation_error: bad preset/)).toBeTruthy()
    api.setRoomSettings.mockResolvedValueOnce(detail(rooms[0]))
    await user.click(within(drawer).getByRole('combobox', { name: 'Preset' }))
    await user.click(screen.getByRole('option', { name: 'Default preset' }))
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenLastCalledWith('!a', { preset_id: null, trigger: 'mention', agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false })
  })

  test('room override placeholders follow the preset chosen in the drawer', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    rooms[0] = { ...rooms[0], effective_preset_id: 'p1' }
    client.listPresets.mockResolvedValue([
      { id: 'p1', name: 'Preset One', is_default: false, project: 'agents', spec: { effort: 'high' } },
      { id: 'p2', name: 'Preset Two', is_default: false, project: 'agents', spec: { effort: 'low' } },
    ])
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect((within(drawer).getByLabelText('Effort') as HTMLInputElement).placeholder).toBe('high')
    await user.click(within(drawer).getByRole('combobox', { name: 'Preset' }))
    await user.click(screen.getByRole('option', { name: 'Preset Two' }))
    expect((within(drawer).getByLabelText('Effort') as HTMLInputElement).placeholder).toBe('low')
  })

  test('room overrides: unchanged are omitted, set ones sent, cleared ones sent as an empty object', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const SET = { model: 'haiku', usage_quota: { seven_day_pct: 30 } }
    rooms[0] = { ...rooms[0], overrides: SET, overrides_by: 'user', effective_preset_id: 'p1' }
    client.listPresets.mockResolvedValue([{ id: 'p1', name: 'Preset One', is_default: false, project: 'agents', spec: { effort: 'high' } }])
    api.setRoomSettings.mockImplementation(async (_id: string, body: { overrides?: Record<string, unknown> }) => detail({ ...rooms[0], overrides: !body.overrides ? rooms[0].overrides : Object.keys(body.overrides).length ? body.overrides : null }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect((within(drawer).getByLabelText('Model') as HTMLInputElement).value).toBe('haiku')
    expect((within(drawer).getByLabelText('Effort') as HTMLInputElement).placeholder).toBe('high')
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings.mock.calls[0][1]).not.toHaveProperty('overrides')
    await user.type(within(drawer).getByLabelText('Effort'), 'low')
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings.mock.calls[1][1].overrides).toEqual({ ...SET, effort: 'low' })
    await user.clear(within(drawer).getByLabelText('Model'))
    await user.clear(within(drawer).getByLabelText('Effort'))
    await user.clear(within(drawer).getByLabelText('Weekly hard limit %'))
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings.mock.calls[2][1].overrides).toEqual({})
  })

  test('room overrides: the questions select is sent in the overrides', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.setRoomSettings.mockImplementation(async (_id: string, body: { overrides?: Record<string, unknown> }) => detail({ ...rooms[0], overrides: body.overrides ?? null }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    await user.click(within(drawer).getByLabelText('Questions'))
    await user.click(screen.getByRole('option', { name: 'chat' }))
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings.mock.calls[0][1].overrides).toEqual({ questions: 'chat' })
  })

  test('saves agents may start chats with the preset and trigger in one call', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    rooms[0] = { ...rooms[0], agents_may_initiate: true }
    api.setRoomSettings.mockResolvedValue(detail({ ...rooms[0], agents_may_initiate: false }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    const toggle = within(drawer).getByRole('switch', { name: 'Agents may start chats' }) as HTMLInputElement
    expect(toggle.checked).toBe(true)
    await user.click(toggle)
    expect(toggle.checked).toBe(false)
    await user.click(within(drawer).getByRole('combobox', { name: 'Trigger' }))
    await user.click(screen.getByRole('option', { name: 'Only when mentioned' }))
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenCalledTimes(1)
    expect(api.setRoomSettings).toHaveBeenCalledWith('!a', { preset_id: null, trigger: 'mention', agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false })
  })

  test('loads and saves the anonymize names toggle, true and false', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    rooms[0] = { ...rooms[0], anonymize_names: false }
    api.setRoomSettings.mockResolvedValue(detail({ ...rooms[0], anonymize_names: true }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    const toggle = within(drawer).getByRole('switch', { name: 'Anonymize names' }) as HTMLInputElement
    expect(toggle.checked).toBe(false)
    expect(within(drawer).getByText(/user-<hash>/)).toBeTruthy()
    await user.click(toggle)
    expect(toggle.checked).toBe(true)
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenLastCalledWith('!a', { preset_id: null, trigger: null, agents_may_initiate: false, anonymize_names: true, agent_aliases: [], agents_may_send_files: false })
    expect(toggle.checked).toBe(true)
    api.setRoomSettings.mockResolvedValue(detail({ ...rooms[0], anonymize_names: false }))
    await user.click(toggle)
    expect(toggle.checked).toBe(false)
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenLastCalledWith('!a', { preset_id: null, trigger: null, agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false })
  })

  test('loads and saves the agents may send files switch, default off', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.setRoomSettings.mockResolvedValue(detail({ ...rooms[0], agents_may_send_files: true }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    const toggle = within(drawer).getByRole('switch', { name: 'Agents may send files' }) as HTMLInputElement
    expect(toggle.checked).toBe(false)
    expect(within(drawer).getByText(/Off by default/)).toBeTruthy()
    await user.click(toggle)
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenLastCalledWith('!a', { preset_id: null, trigger: null, agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: true })
    expect(toggle.checked).toBe(true)
  })

  test('shows the agents may send files switch on for an enabled room', async () => {
    rooms[0] = { ...rooms[0], agents_may_send_files: true }
    mount()
    await flush()
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByText('Alice DM'))
    await flush()
    expect((within(screen.getByRole('dialog')).getByRole('switch', { name: 'Agents may send files' }) as HTMLInputElement).checked).toBe(true)
  })

  test('shows an attachment chip only for rows with media', async () => {
    api.listRoomMessages.mockResolvedValue([
      msg('m1', { media_kind: 'image', media_size: 183211, media_status: 'attached', body: null }),
      msg('m2', { media_kind: 'file', media_size: 2048, media_status: 'not_attached', media_reason: 'unsupported_type' }),
      msg('m3'),
    ])
    mount()
    await flush()
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByText('Alice DM'))
    await flush()
    expect(screen.getByText('photo, 179 KB, attached')).toBeTruthy()
    expect(screen.getByText('file, 2 KB, not attached: unsupported_type')).toBeTruthy()
    expect(within(screen.getByText('body m3').closest('tr')!).queryByText(/KB|attached/)).toBeNull()
    expect(screen.getAllByText(/attached/)).toHaveLength(2)
  })

  test('loads, edits, saves and clears agent aliases', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    rooms[0] = { ...rooms[0], agent_aliases: ['bot', 'Agent'] }
    api.setRoomSettings.mockResolvedValueOnce(detail({ ...rooms[0], agent_aliases: ['bot', 'helper'], agents_may_send_files: false }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    const field = within(drawer).getByRole('textbox', { name: 'Agent aliases' }) as HTMLInputElement
    expect(field.value).toBe('bot, Agent')
    expect(within(drawer).getByText("Comma-separated names people use to call the agent here, e.g. bot. Matched as whole words; the bot's own tag and replies to it always work.")).toBeTruthy()
    await user.clear(field)
    await user.type(field, 'bot, helper')
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenLastCalledWith('!a', { preset_id: null, trigger: null, agents_may_initiate: false, anonymize_names: false, agent_aliases: ['bot', 'helper'], agents_may_send_files: false })
    expect(field.value).toBe('bot, helper')
    api.setRoomSettings.mockResolvedValueOnce(detail({ ...rooms[0], agent_aliases: [], agents_may_send_files: false }))
    await user.clear(field)
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(api.setRoomSettings).toHaveBeenLastCalledWith('!a', { preset_id: null, trigger: null, agents_may_initiate: false, anonymize_names: false, agent_aliases: [], agents_may_send_files: false })
    expect(field.value).toBe('')
  })

  test('shows the server error for an invalid alias', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.setRoomSettings.mockRejectedValueOnce(new ApiError(422, 'invalid_request', 'alias too long'))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    await user.type(within(drawer).getByRole('textbox', { name: 'Agent aliases' }), 'x')
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await flush()
    expect(within(drawer).getByText(/invalid_request: alias too long/)).toBeTruthy()
  })

  test('shows the anonymize names toggle on for an anonymized room', async () => {
    rooms[0] = { ...rooms[0], anonymize_names: true }
    mount()
    await flush()
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByText('Alice DM'))
    await flush()
    const toggle = within(screen.getByRole('dialog')).getByRole('switch', { name: 'Anonymize names' }) as HTMLInputElement
    expect(toggle.checked).toBe(true)
  })

  test('allows and denies a room', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.addRule.mockResolvedValue({})
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    let drawer = screen.getByRole('dialog')
    await user.click(within(drawer).getByRole('button', { name: 'Allow room' }))
    expect(api.addRule).not.toHaveBeenCalled()
    await user.click(within(screen.getAllByRole('dialog').at(-1)!).getByRole('button', { name: 'Allow' }))
    await flush(500)
    expect(api.addRule).toHaveBeenLastCalledWith({ list: 'allow', kind: 'room', value: '!a' })
    await user.click(within(drawer).getByRole('button', { name: 'Deny room' }))
    await user.click(within(screen.getAllByRole('dialog').at(-1)!).getByRole('button', { name: 'Deny' }))
    await flush(500)
    expect(api.addRule).toHaveBeenLastCalledWith({ list: 'deny', kind: 'room', value: '!a' })
    await user.keyboard('{Escape}')
    await flush()

    for (const name of ['Crew', 'Bridge']) {
      await user.click(screen.getByText(name))
      await flush()
      drawer = screen.getByRole('dialog')
      expect((within(drawer).getByRole('button', { name: 'Allow room' }) as HTMLButtonElement).disabled).toBe(true)
      expect((within(drawer).getByRole('button', { name: 'Deny room' }) as HTMLButtonElement).disabled).toBe(true)
      await user.keyboard('{Escape}')
      await flush()
    }
  })

  test('removes an existing room rule', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.listRules.mockResolvedValue({ allow: [{ id: 9, list: 'allow', kind: 'room', value: '!a', note: null, created_at: '2026-10-25T10:00:00Z' }], deny: [] })
    api.deleteRule.mockResolvedValue(undefined)
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).queryByRole('button', { name: 'Allow room' })).toBeNull()
    await user.click(within(drawer).getByRole('button', { name: 'Remove rule' }))
    await user.click(within(screen.getAllByRole('dialog').at(-1)!).getByRole('button', { name: 'Remove' }))
    await flush()
    expect(api.deleteRule).toHaveBeenCalledWith(9)
  })

  test('surfaces a rules load failure and offers no rule actions', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.listRules.mockRejectedValue(Object.assign(new Error('rules down'), { code: 'unavailable' }))
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText(/unavailable: rules down/)).toBeTruthy()
    for (const name of ['Allow room', 'Deny room']) {
      expect((within(drawer).getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true)
    }
    expect(within(drawer).queryByRole('button', { name: 'Remove rule' })).toBeNull()
  })

  test('shows recent messages', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    api.listRoomMessages.mockImplementation(async (_id: string, o: { beforeId?: string } = {}) =>
      o.beforeId ? [msg('0', { body: 'ancient' })] : [
        msg('2', { direction: 'out', body: 'agent reply', sender_name: 'Bot', status: 'failed', reason: 'boom' }),
        msg('1', { body: null, status: 'ignored', reason: 'not mentioned' }),
        ...Array.from({ length: 48 }, (_, i) => msg(`f${i}`)),
      ])
    mount()
    await flush()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText('agent reply')).toBeTruthy()
    expect(within(drawer).getByText('not stored')).toBeTruthy()
    expect(within(drawer).getByLabelText('failed: boom')).toBeTruthy()
    expect(within(drawer).getByLabelText('ignored: not mentioned')).toBeTruthy()
    expect(within(drawer).getByText('Bot')).toBeTruthy()
    await user.click(within(drawer).getByRole('button', { name: 'Load older' }))
    await flush()
    expect(api.listRoomMessages).toHaveBeenLastCalledWith('!a', { limit: 50, beforeId: 'f47' })
    expect(within(drawer).getByText('ancient')).toBeTruthy()
  })

  test('opens a room whose feed has sent and pending agent replies (Matrix v12 room id)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const v12 = '!AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde'
    rooms = [room(v12, { name: 'V12 DM', preset_id: '00000000-0000-0000-0000-000000000001' })]
    api.listRoomMessages.mockResolvedValue([
      msg('out-2', { direction: 'out', body: 'queued reply', status: 'pending' }),
      msg('out-1', { direction: 'out', body: 'agent hello', status: 'sent' }),
    ])
    mount()
    await flush()
    await user.click(screen.getByText('V12 DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(api.getRoom).toHaveBeenCalledWith(v12)
    expect(within(drawer).getByText('agent hello')).toBeTruthy()
    expect(within(drawer).getByLabelText('sent')).toBeTruthy()
    expect(within(drawer).getByLabelText('pending')).toBeTruthy()
    expect(within(drawer).getByRole('combobox', { name: 'Preset' })).toBeTruthy()
  })

  test('warns on unhealthy sync', async () => {
    api.getMeta.mockResolvedValue({ user_id: '@bot:hs', sync: { healthy: false, last_sync_at: null }, default_policy: 'deny', group_trigger: 'mention', homeserver_url: 'h', rule_kinds: {} })
    mount()
    await flush()
    expect(screen.getByText('@bot:hs')).toBeTruthy()
    expect(screen.getByText(/sync is unhealthy/i)).toBeTruthy()
  })
})

describe('ChatsPage tables on phones', () => {
  beforeEach(() => setViewport(375, { coarse: true }))

  test('rooms are one card each with their meta fields, and tapping Open opens the drawer', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mount()
    await flush()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(3)
    const card = screen.getByRole('article', { name: 'Room Alice DM' })
    const c = within(card)
    for (const f of ['Kind', 'Flags', 'Access', 'Session', 'Last activity', 'Queued']) expect(c.getByText(f, { selector: 'dt' })).toBeTruthy()
    for (const f of ['Members', 'Preset', 'Trigger']) expect(c.queryByText(f, { selector: 'dt' })).toBeNull()
    expect(c.getByText('Queued', { selector: 'dt' }).nextElementSibling?.textContent).toBe('3')
    expect(c.getByText('Message request')).toBeTruthy()
    await user.click(c.getByRole('button', { name: 'Open Room Alice DM' }))
    await flush()
    expect(screen.getByRole('dialog', { name: 'Room details' })).toBeTruthy()
  })

  test('the session link inside a card opens the session, not the drawer', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mount()
    await flush()
    await user.click(within(screen.getByRole('article', { name: 'Room Alice DM' })).getByRole('link', { name: 'agent-x' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('the room drawer members and messages are cards', async () => {
    api.listRoomMessages.mockResolvedValue([msg('m1')])
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mount()
    await flush()
    await user.click(screen.getByRole('button', { name: 'Open Room Alice DM' }))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).queryByRole('table')).toBeNull()
    const member = within(drawer).getByRole('article', { name: 'Member Alice' })
    for (const f of ['Matrix id', 'Facebook id', 'Access']) expect(within(member).getByText(f, { selector: 'dt' })).toBeTruthy()
    expect(within(member).getByText('@fb_1:hs')).toBeTruthy()
    const message = within(drawer).getByRole('article', { name: /^Message / })
    for (const f of ['Dir', 'Sender', 'Status']) expect(within(message).getByText(f, { selector: 'dt' })).toBeTruthy()
    expect(within(message).getByText('body m1')).toBeTruthy()
  })
})

describe('ChatsPage tables on wide screens', () => {
  test('rooms, members and messages are tables with every column', async () => {
    api.listRoomMessages.mockResolvedValue([msg('m1')])
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    mount()
    await flush()
    const rooms = screen.getByRole('table', { name: 'Rooms' })
    for (const h of ['Name', 'Kind', 'Flags', 'Members', 'Access', 'Preset', 'Project', 'Trigger', 'Session', 'Last activity', 'Queued']) expect(within(rooms).getByRole('columnheader', { name: h })).toBeTruthy()
    await user.click(screen.getByText('Alice DM'))
    await flush()
    const drawer = screen.getByRole('dialog')
    expect(within(within(drawer).getByRole('table', { name: 'Members' })).getByText('@fb_1:hs')).toBeTruthy()
    const messages = within(drawer).getByRole('table', { name: 'Messages' })
    for (const h of ['Dir', 'Time', 'Sender', 'Body', 'Status']) expect(within(messages).getByRole('columnheader', { name: h })).toBeTruthy()
  })
})
