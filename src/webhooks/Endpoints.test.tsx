// @vitest-environment jsdom
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ThemeProvider } from '@mui/material/styles'
import { EditorView } from '@codemirror/view'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { ApiError } from '../api/client'
import { theme } from '../theme'
import type { EndpointCreated, EndpointView } from './api'
import { EndpointFormDialog } from './EndpointFormDialog'
import { CredentialsDialog } from './CredentialsDialog'
import { EndpointsList } from './EndpointsList'
import { setViewport } from '../test/viewport'

const api = vi.hoisted(() => ({
  createEndpoint: vi.fn(),
  patchEndpoint: vi.fn(),
  cloneEndpoint: vi.fn(),
  rotateEndpoint: vi.fn(),
  deleteEndpoint: vi.fn(),
  listEndpoints: vi.fn(),
  previewTemplate: vi.fn(),
  getMeta: vi.fn(),
}))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), ...api }))
const client = vi.hoisted(() => ({ listPresets: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...client }))

const META = {
  filter_fields: {
    'github-pr': ['author', 'labels', 'source_branch'],
    'gitlab-mr': ['author', 'labels', 'target_branch'],
    'grafana-alert': ['labels', 'title', 'body'],
  },
}
const BASIC = { auth_mode: 'basic', auth_header: null, hmac_algorithm: null, hmac_prefix: null, hmac_timestamp_header: null }
const PASSWORD = 'pw-secret-0123456789'
const view = (over: Partial<EndpointView> = {}): EndpointView =>
  ({
    id: 1, suffix: 'abc', url: 'https://h.example/webhook/abc', type: 'github-pr', preset_id: 'p1', prompt_template: null,
    username: 'user1', created_at: '2026-10-25T10:00:00Z', credentials_rotated_at: null, filters: { allow: [], deny: [] },
    auth_mode: 'basic', auth_header: null, hmac_algorithm: null, hmac_prefix: null, hmac_timestamp_header: null, has_secret: false,
    updated_at: '2026-10-25T10:00:00Z', ...over,
  }) as EndpointView
const created = (over: Partial<EndpointCreated> = {}): EndpointCreated => ({ ...view(), password: PASSWORD, secret: null, ...over }) as EndpointCreated

const wrap = (ui: React.ReactElement) => <MemoryRouter initialEntries={['/settings/webhooks']}><ThemeProvider theme={theme}><Routes><Route path="/settings/:section/*" element={ui} /></Routes></ThemeProvider></MemoryRouter>
const apiError = (status: number, code: string, message: string) => new ApiError(status, code, message)

beforeEach(() => {
  setViewport(1440)
  Object.values(api).forEach((m) => m.mockReset())
  client.listPresets.mockReset()
  api.getMeta.mockResolvedValue(META)
  client.listPresets.mockResolvedValue([
    { id: 'p1', name: 'Default preset', is_default: true, project: 'platform' },
    { id: 'p2', name: 'Other preset', is_default: false, project: 'infra' },
  ])
  api.listEndpoints.mockResolvedValue([view(), view({ id: 2, suffix: 'g2', url: 'https://h.example/webhook/g2', type: 'grafana-alert', preset_id: 'p2', username: 'user2', credentials_rotated_at: '2026-10-26T10:00:00Z' })])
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

/** Replaces the prompt template in the (lazy) code editor. */
const setTemplate = async (text: string) => {
  const view = await waitFor(() => {
    const v = EditorView.findFromDOM(screen.getByTestId('file-editor'))
    if (!v) throw new Error('editor not ready')
    return v
  })
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
}

const pickPreset = async (u: ReturnType<typeof userEvent.setup>, name: string) => {
  await u.click(await screen.findByRole('combobox', { name: 'Preset' }))
  await u.click(await screen.findByRole('option', { name: new RegExp(name) }))
}
const mountCreate = () => {
  const onCreated = vi.fn()
  const onClose = vi.fn()
  render(wrap(<EndpointFormDialog open mode="create" onClose={onClose} onDone={onCreated} />))
  return { onCreated, onClose }
}

describe('create', () => {
  test('create with defaults sends type and preset and reports the created endpoint', async () => {
    api.createEndpoint.mockResolvedValue(created())
    const u = userEvent.setup()
    const { onCreated } = mountCreate()
    await pickPreset(u, 'Default preset')
    await u.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(api.createEndpoint).toHaveBeenCalledWith({ type: 'github-pr', preset_id: 'p1', ...BASIC })
    expect(onCreated.mock.calls[0][0].password).toBe(PASSWORD)
  })

  test('create with suffix, credentials and template sends them', async () => {
    api.createEndpoint.mockResolvedValue(created())
    const u = userEvent.setup()
    mountCreate()
    await u.click(screen.getByRole('combobox', { name: 'Type' }))
    await u.click(await screen.findByRole('option', { name: 'GitLab MR' }))
    await pickPreset(u, 'Other preset')
    await u.type(screen.getByLabelText('Suffix'), 'my.hook_1')
    await u.click(screen.getByLabelText('Set credentials'))
    await u.type(screen.getByLabelText('Username'), 'bob')
    await u.type(screen.getByLabelText('Password'), 'a-long-enough-password')
    await setTemplate('Review {{ repo }}')
    await u.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(api.createEndpoint).toHaveBeenCalled())
    expect(api.createEndpoint).toHaveBeenCalledWith({
      type: 'gitlab-mr', preset_id: 'p2', ...BASIC, suffix: 'my.hook_1', username: 'bob', password: 'a-long-enough-password', prompt_template: 'Review {{ repo }}',
    })
  })

  test('create requires a preset', async () => {
    const u = userEvent.setup()
    mountCreate()
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true)
    await pickPreset(u, 'Default preset')
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(false)
  })

  test('create rejects a short password and a bad suffix client-side', async () => {
    const u = userEvent.setup()
    mountCreate()
    await pickPreset(u, 'Default preset')
    await u.type(screen.getByLabelText('Suffix'), 'bad suffix!')
    expect(screen.getByText(/letters, digits/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true)
    await u.clear(screen.getByLabelText('Suffix'))
    await u.click(screen.getByLabelText('Set credentials'))
    await u.type(screen.getByLabelText('Username'), 'bob')
    await u.type(screen.getByLabelText('Password'), 'short')
    expect(screen.getByText(/At least 16/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true)
  })

  test('create shows the template preview with the example JSON and the rendered prompt', async () => {
    api.previewTemplate.mockResolvedValue({ prompt: 'Review acme/app' })
    const u = userEvent.setup()
    mountCreate()
    await setTemplate('Review {{ repo }}')
    const example = screen.getByLabelText('Example JSON') as HTMLTextAreaElement
    expect(JSON.parse(example.value)).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Preview' }))
    await screen.findByText('Review acme/app')
    expect(api.previewTemplate).toHaveBeenCalledWith({ template: 'Review {{ repo }}', type: 'github-pr', example: JSON.parse(example.value) })
  })

  test('the template editor previews through the webhook preview with the example JSON', async () => {
    api.previewTemplate.mockResolvedValue({ prompt: 'Review acme/app' })
    const u = userEvent.setup()
    mountCreate()
    await setTemplate('Review {{ repo }}')
    await u.click(screen.getByRole('button', { name: 'Preview template' }))
    expect((await screen.findByTestId('template-rendered')).textContent).toBe('Review acme/app')
    const example = screen.getByLabelText('Example JSON') as HTMLTextAreaElement
    expect(api.previewTemplate).toHaveBeenCalledWith({ template: 'Review {{ repo }}', type: 'github-pr', example: JSON.parse(example.value) })
  })

  test('the template editor shows the backend render error', async () => {
    api.previewTemplate.mockRejectedValue(apiError(422, 'invalid_request', 'line 1: undefined name'))
    const u = userEvent.setup()
    mountCreate()
    await setTemplate('{{ nope }}')
    await u.click(screen.getByRole('button', { name: 'Preview template' }))
    expect((await screen.findByRole('alert')).textContent).toContain('line 1: undefined name')
  })

  test('create preview shows the render error and rejects invalid example JSON', async () => {
    api.previewTemplate.mockRejectedValue(apiError(422, 'invalid_request', 'line 1: undefined name'))
    const u = userEvent.setup()
    mountCreate()
    await setTemplate('{{ nope }}')
    await u.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText(/line 1: undefined name/)).toBeTruthy()
    const example = screen.getByLabelText('Example JSON')
    await u.clear(example)
    await u.click(example)
    await u.paste('{oops')
    api.previewTemplate.mockClear()
    await u.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText(/Example JSON is not valid JSON/)).toBeTruthy()
    expect(api.previewTemplate).not.toHaveBeenCalled()
  })
})

describe('project column', () => {
  test('shows the project of each endpoint preset', async () => {
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeTruthy()
    const first = (await screen.findByText('https://h.example/webhook/abc')).closest('tr')!
    await waitFor(() => expect(within(first).getByText('platform')).toBeTruthy())
    const second = screen.getByText('https://h.example/webhook/g2').closest('tr')!
    expect(within(second).getByText('infra')).toBeTruthy()
  })
})

describe('error', () => {
  test('error 409 suffix_taken is shown in the dialog', async () => {
    api.createEndpoint.mockRejectedValue(apiError(409, 'suffix_taken', 'suffix already used'))
    const u = userEvent.setup()
    const { onCreated } = mountCreate()
    await pickPreset(u, 'Default preset')
    await u.type(screen.getByLabelText('Suffix'), 'dup')
    await u.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText(/suffix_taken: suffix already used/)).toBeTruthy()
    expect(onCreated).not.toHaveBeenCalled()
  })

  test('error 422 is shown in the dialog', async () => {
    api.createEndpoint.mockRejectedValue(apiError(422, 'invalid_request', 'template line 2: bad tag'))
    const u = userEvent.setup()
    mountCreate()
    await pickPreset(u, 'Default preset')
    await u.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText(/template line 2: bad tag/)).toBeTruthy()
  })
})

describe('credentials dialog', () => {
  test('create shows the full URL, username and password once with the type hint', async () => {
    const onClose = vi.fn()
    const { rerender } = render(wrap(<CredentialsDialog endpoint={created()} onClose={onClose} />))
    expect(screen.getByText(PASSWORD)).toBeTruthy()
    expect(screen.getByText('user1')).toBeTruthy()
    expect(screen.getByText('https://h.example/webhook/abc')).toBeTruthy()
    expect(screen.getByText('The password is shown only now. Rotate the credentials to get a new one.')).toBeTruthy()
    expect(screen.getByText(/https:\/\/<user>:<password>@<host>\/webhook\/<suffix>/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Copy/ })).toHaveLength(3)
    rerender(wrap(<CredentialsDialog endpoint={created({ type: 'grafana-alert' })} onClose={onClose} />))
    expect(screen.getByText(/basic auth/i)).toBeTruthy()
    rerender(wrap(<CredentialsDialog endpoint={null} onClose={onClose} />))
    expect(screen.queryByText(PASSWORD)).toBeNull()
  })

  test.each(['github-pr', 'github-issue'])('create hint for %s names the JSON content type', (type) => {
    render(wrap(<CredentialsDialog endpoint={created({ type })} onClose={() => {}} />))
    expect(screen.getByText(/Content type: application\/json/)).toBeTruthy()
  })

  test('create copy buttons write to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const u = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(wrap(<CredentialsDialog endpoint={created()} onClose={() => {}} />))
    await u.click(screen.getByRole('button', { name: 'Copy password' }))
    expect(writeText).toHaveBeenCalledWith(PASSWORD)
  })
})

const SECRET = 'sec-once-0123456789'
const gitlabView = (over: Partial<EndpointView> = {}) =>
  view({ id: 3, suffix: 'gl', url: 'https://h.example/webhook/gl', type: 'gitlab-mr', username: null, auth_mode: 'header', auth_header: 'X-Gitlab-Token', has_secret: true, ...over })
const secretCreated = (over: Partial<EndpointCreated> = {}) => created({ ...gitlabView(), password: null, secret: SECRET, ...over })

describe('credentials dialog for secret modes', () => {
  test('shows the secret once with the header name and the sender hint, no username or password', () => {
    render(wrap(<CredentialsDialog endpoint={secretCreated()} onClose={() => {}} />))
    expect(screen.getByText(SECRET)).toBeTruthy()
    expect(screen.getByText('X-Gitlab-Token')).toBeTruthy()
    expect(screen.getByText('https://h.example/webhook/gl')).toBeTruthy()
    expect(screen.getByText('The secret is shown only now. Rotate the secret to get a new one.')).toBeTruthy()
    expect(screen.getByText(/Secret token/)).toBeTruthy()
    expect(screen.queryByText('Username')).toBeNull()
    expect(screen.queryByText('Password')).toBeNull()
  })

  test('bearer and hmac show their own hints', () => {
    const { rerender } = render(wrap(<CredentialsDialog endpoint={secretCreated({ auth_mode: 'bearer', auth_header: null })} onClose={() => {}} />))
    expect(screen.getByText(/Authorization: Bearer <secret>/)).toBeTruthy()
    rerender(wrap(<CredentialsDialog endpoint={secretCreated({ auth_mode: 'hmac', auth_header: 'X-Hub-Signature-256', type: 'github-pr' })} onClose={() => {}} />))
    expect(screen.getByText(/paste the secret into the webhook "Secret" field/)).toBeTruthy()
  })

  test('copy writes the secret', async () => {
    const u = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(wrap(<CredentialsDialog endpoint={secretCreated()} onClose={() => {}} />))
    await u.click(screen.getByRole('button', { name: 'Copy secret' }))
    expect(writeText).toHaveBeenCalledWith(SECRET)
  })

  test('closing clears it from the DOM', async () => {
    const u = userEvent.setup()
    const Host = () => {
      const [ep, setEp] = useState<EndpointCreated | null>(secretCreated())
      return <CredentialsDialog endpoint={ep} onClose={() => setEp(null)} />
    }
    render(wrap(<Host />))
    expect(screen.getByText(SECRET)).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByText(SECRET)).toBeNull())
    expect(document.body.textContent).not.toContain(SECRET)
  })
})

describe('list actions', () => {
  beforeEach(() => {
    api.listEndpoints.mockResolvedValue([gitlabView()])
  })
  const mountList = async (onChanged = vi.fn()) => {
    render(wrap(<EndpointsList refreshKey={0} onChanged={onChanged} />))
    const row = (await screen.findByText('https://h.example/webhook/gl')).closest('tr')!
    return { row, onChanged }
  }

  test('the list shows the auth mode and never a secret', async () => {
    const { row } = await mountList()
    expect(within(row).getByText('header')).toBeTruthy()
    expect(document.body.textContent).not.toContain(SECRET)
  })

  test('Edit opens the form prefilled; a save without a mode change shows no credentials', async () => {
    api.patchEndpoint.mockResolvedValue(created({ ...gitlabView({ suffix: 'gl2' }), password: null, secret: null }))
    const u = userEvent.setup()
    const { row, onChanged } = await mountList()
    await u.click(within(row).getByRole('button', { name: 'Edit' }))
    const dlg = await screen.findByRole('dialog', { name: 'Edit endpoint' })
    await u.clear(within(dlg).getByLabelText('Suffix'))
    await u.type(within(dlg).getByLabelText('Suffix'), 'gl2')
    await u.click(within(dlg).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.patchEndpoint).toHaveBeenCalledWith('3', { suffix: 'gl2' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit endpoint' })).toBeNull())
    expect(screen.queryByRole('dialog', { name: 'Endpoint credentials' })).toBeNull()
  })

  test('an edit that changes the auth mode warns, then reveals the new secret once', async () => {
    api.patchEndpoint.mockResolvedValue(created({ ...gitlabView({ auth_mode: 'bearer', auth_header: null }), password: null, secret: SECRET }))
    const u = userEvent.setup()
    const { row } = await mountList()
    await u.click(within(row).getByRole('button', { name: 'Edit' }))
    const dlg = await screen.findByRole('dialog', { name: 'Edit endpoint' })
    await u.click(within(dlg).getByRole('combobox', { name: 'Auth preset' }))
    await u.click(await screen.findByRole('option', { name: /^Grafana \(bearer/ }))
    expect(within(dlg).getByText(/new secret is issued/i)).toBeTruthy()
    await u.click(within(dlg).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(SECRET)).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByText(SECRET)).toBeNull())
  })

  test('Rotate from the edit form goes through the rotate confirmation and reveals the new secret', async () => {
    api.rotateEndpoint.mockResolvedValue(secretCreated())
    const u = userEvent.setup()
    const { row } = await mountList()
    await u.click(within(row).getByRole('button', { name: 'Edit' }))
    await u.click(await screen.findByRole('button', { name: 'Rotate secret' }))
    expect(screen.queryByRole('dialog', { name: 'Edit endpoint' })).toBeNull()
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rotate' }))
    expect(await screen.findByText(SECRET)).toBeTruthy()
    expect(api.rotateEndpoint).toHaveBeenCalledWith('3')
  })

  test('Clone issues a new endpoint and reveals its secret once; the list never shows it', async () => {
    api.cloneEndpoint.mockResolvedValue(secretCreated({ id: 4, suffix: 'copy', url: 'https://h.example/webhook/copy' }))
    const u = userEvent.setup()
    const { row, onChanged } = await mountList()
    await u.click(within(row).getByRole('button', { name: 'Clone' }))
    const dlg = await screen.findByRole('dialog', { name: 'Clone endpoint' })
    await u.click(within(dlg).getByRole('button', { name: 'Clone' }))
    expect(await screen.findByText(SECRET)).toBeTruthy()
    expect(api.cloneEndpoint).toHaveBeenCalledWith('3', {})
    expect(onChanged).toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByText(SECRET)).toBeNull())
    expect(document.body.textContent).not.toContain(SECRET)
  })

  test('uses no browser alert, confirm or prompt', async () => {
    const spies = [vi.spyOn(window, 'alert'), vi.spyOn(window, 'confirm'), vi.spyOn(window, 'prompt')]
    const u = userEvent.setup()
    const { row } = await mountList()
    await u.click(within(row).getByRole('button', { name: 'Rotate credentials' }))
    await u.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await u.click(within(row).getByRole('button', { name: 'Delete' }))
    await u.click(screen.getByRole('button', { name: 'Cancel' }))
    spies.forEach((spy) => expect(spy).not.toHaveBeenCalled())
  })
})

describe('list', () => {
  test('list renders URL, type, preset name, username and copy buttons, never the password', async () => {
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    const row = (await screen.findByText('https://h.example/webhook/abc')).closest('tr')!
    expect(within(row).getByText('github-pr')).toBeTruthy()
    expect(within(row).getByText('Default preset')).toBeTruthy()
    expect(within(row).getByText('user1')).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'Copy URL' })).toBeTruthy()
    expect(screen.getByText('Other preset')).toBeTruthy()
    expect(document.body.textContent).not.toContain(PASSWORD)
  })

  test('list empty state offers a create button', async () => {
    api.listEndpoints.mockResolvedValue([])
    const onCreate = vi.fn()
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} onCreate={onCreate} />))
    expect(await screen.findByText('No endpoints yet')).toBeTruthy()
    await userEvent.setup().click(screen.getByRole('button', { name: 'New endpoint' }))
    expect(onCreate).toHaveBeenCalled()
  })

  test('list reloads when refreshKey changes', async () => {
    const { rerender } = render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    await screen.findByText('https://h.example/webhook/abc')
    rerender(wrap(<EndpointsList refreshKey={1} onChanged={() => {}} />))
    await waitFor(() => expect(api.listEndpoints).toHaveBeenCalledTimes(2))
  })
})

describe('rotate and delete', () => {
  test('rotate asks, calls the API, shows the new credentials and drops the password on close', async () => {
    api.rotateEndpoint.mockResolvedValue(created({ password: 'new-password-0123456789' }))
    const onChanged = vi.fn()
    const u = userEvent.setup()
    render(wrap(<EndpointsList refreshKey={0} onChanged={onChanged} />))
    const row = (await screen.findByText('https://h.example/webhook/abc')).closest('tr')!
    await u.click(within(row).getByRole('button', { name: 'Rotate credentials' }))
    expect(api.rotateEndpoint).not.toHaveBeenCalled()
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rotate' }))
    expect(await screen.findByText('new-password-0123456789')).toBeTruthy()
    expect(api.rotateEndpoint).toHaveBeenCalledWith('1')
    expect(onChanged).toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByText('new-password-0123456789')).toBeNull())
    expect(document.body.textContent).not.toContain('new-password-0123456789')
  })

  test('rotate cancel does not call the API', async () => {
    const u = userEvent.setup()
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    const row = (await screen.findByText('https://h.example/webhook/abc')).closest('tr')!
    await u.click(within(row).getByRole('button', { name: 'Rotate credentials' }))
    await u.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.rotateEndpoint).not.toHaveBeenCalled()
  })

  test('delete asks naming the URL, then calls the API and refreshes', async () => {
    api.deleteEndpoint.mockResolvedValue(undefined)
    const onChanged = vi.fn()
    const u = userEvent.setup()
    render(wrap(<EndpointsList refreshKey={0} onChanged={onChanged} />))
    const row = (await screen.findByText('https://h.example/webhook/abc')).closest('tr')!
    await u.click(within(row).getByRole('button', { name: 'Delete' }))
    const dlg = screen.getByRole('dialog')
    expect(within(dlg).getByText(/https:\/\/h\.example\/webhook\/abc/)).toBeTruthy()
    expect(api.deleteEndpoint).not.toHaveBeenCalled()
    await u.click(within(dlg).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(api.deleteEndpoint).toHaveBeenCalledWith('1'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })
})

describe('filters', () => {
  const addDenyRule = async (u: ReturnType<typeof userEvent.setup>, field: string, value: string) => {
    await u.click(await screen.findByRole('button', { name: 'Add deny rule' }))
    const deny = screen.getByRole('region', { name: /^Deny/ })
    await u.click(within(deny).getByRole('combobox', { name: 'Field' }))
    await u.click(await screen.findByRole('option', { name: field }))
    await u.click(within(deny).getByLabelText('Values'))
    await u.paste(value)
  }

  test('sends filters on create', async () => {
    api.createEndpoint.mockResolvedValue(created())
    const u = userEvent.setup()
    const { onCreated } = mountCreate()
    await pickPreset(u, 'Default preset')
    await addDenyRule(u, 'author', 'dependabot')
    await u.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(api.createEndpoint).toHaveBeenCalledWith({
      type: 'github-pr', preset_id: 'p1', ...BASIC,
      filters: { allow: [], deny: [{ field: 'author', match: 'equals', values: ['dependabot'] }] },
    })
  })

  test('offers the meta fields of the type', async () => {
    const u = userEvent.setup()
    mountCreate()
    await u.click(await screen.findByRole('button', { name: 'Add allow rule' }))
    await u.click(screen.getByRole('combobox', { name: 'Field' }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['author', 'labels', 'source_branch'])
    await u.keyboard('{Escape}')
    await u.click(screen.getByRole('combobox', { name: 'Type' }))
    await u.click(await screen.findByRole('option', { name: 'GitLab MR' }))
    await u.click(screen.getByRole('combobox', { name: 'Field' }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['author', 'labels', 'target_branch'])
  })

  test('previews filters without a template', async () => {
    api.previewTemplate.mockResolvedValue({ prompt: null, filters: { passed: false, reason: 'deny rule author matched' } })
    const u = userEvent.setup()
    mountCreate()
    const button = screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    await addDenyRule(u, 'author', 'alice')
    expect(button.disabled).toBe(false)
    await u.click(button)
    expect(await screen.findByText(/Ignored: deny rule author matched/)).toBeTruthy()
    const example = screen.getByLabelText('Example JSON') as HTMLTextAreaElement
    expect(api.previewTemplate).toHaveBeenCalledWith({
      type: 'github-pr', example: JSON.parse(example.value),
      filters: { allow: [], deny: [{ field: 'author', match: 'equals', values: ['alice'] }] },
    })
    expect(screen.queryByText('Rendered prompt')).toBeNull()
  })

  test('shows passes the filters', async () => {
    api.previewTemplate.mockResolvedValue({ prompt: 'Review acme/app', filters: { passed: true, reason: null } })
    const u = userEvent.setup()
    mountCreate()
    await setTemplate('Review {{ repo }}')
    await addDenyRule(u, 'author', 'bob')
    await u.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('Review acme/app')).toBeTruthy()
    expect(screen.getByText('Passes the filters')).toBeTruthy()
  })

  test('clears the preview result when a filter rule changes', async () => {
    api.previewTemplate.mockResolvedValue({ prompt: 'Review acme/app', filters: { passed: true, reason: null } })
    const u = userEvent.setup()
    mountCreate()
    await setTemplate('Review {{ repo }}')
    await addDenyRule(u, 'author', 'bob')
    await u.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('Passes the filters')).toBeTruthy()
    expect(screen.getByText('Review acme/app')).toBeTruthy()
    await u.click(within(screen.getByRole('region', { name: /^Deny/ })).getByLabelText('Values'))
    await u.paste('x')
    expect(screen.queryByText('Passes the filters')).toBeNull()
    expect(screen.queryByText('Review acme/app')).toBeNull()
  })

  test('does not mount the editor until the meta is loaded', async () => {
    let resolve!: (m: typeof META) => void
    api.getMeta.mockReturnValue(new Promise((r) => { resolve = r }))
    mountCreate()
    expect(screen.queryByRole('button', { name: 'Add deny rule' })).toBeNull()
    resolve(META)
    expect(await screen.findByRole('button', { name: 'Add deny rule' })).toBeTruthy()
  })
})

describe('EndpointsList on phones', () => {
  beforeEach(() => setViewport(375, { coarse: true }))

  test('one card per endpoint with its meta fields and an actions menu', async () => {
    const user = userEvent.setup()
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    const card = await screen.findByRole('article', { name: 'Endpoint abc' })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    const c = within(card)
    for (const f of ['Type', 'Created', 'Rotated']) expect(c.getByText(f, { selector: 'dt' })).toBeTruthy()
    for (const f of ['Auth', 'Preset', 'Username']) expect(c.queryByText(f, { selector: 'dt' })).toBeNull()
    expect(c.getByText('Rotated', { selector: 'dt' }).nextElementSibling?.textContent).toBe('-')
    expect(c.getByText('https://h.example/webhook/abc')).toBeTruthy()
    expect(c.queryByRole('button', { name: 'Delete' })).toBeNull()
    await user.click(c.getByRole('button', { name: 'Actions for Endpoint abc' }))
    for (const a of ['Edit', 'Clone', 'Filters (0)', 'Rotate credentials', 'Delete']) expect(await screen.findByRole('menuitem', { name: `${a} Endpoint abc` })).toBeTruthy()
  })

  test('Rotate credentials in the menu opens the confirm', async () => {
    const user = userEvent.setup()
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    await user.click(await screen.findByRole('button', { name: 'Actions for Endpoint abc' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Rotate credentials Endpoint abc' }))
    expect(await screen.findByText('Rotate credentials?')).toBeTruthy()
  })
})

describe('EndpointsList on wide screens', () => {
  test('is a table with every column and inline row buttons', async () => {
    render(wrap(<EndpointsList refreshKey={0} onChanged={() => {}} />))
    const table = await screen.findByRole('table', { name: 'Endpoints' })
    for (const h of ['URL', 'Type', 'Auth', 'Preset', 'Project', 'Username', 'Created', 'Rotated']) expect(within(table).getByRole('columnheader', { name: h })).toBeTruthy()
    expect(within(table).getAllByRole('button', { name: 'Delete' })).toHaveLength(2)
  })
})
