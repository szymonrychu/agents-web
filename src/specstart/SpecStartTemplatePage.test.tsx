// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SpecStartTemplateView } from '../api/client'
import { editorText, setEditorText, stubRangeRects } from '../editor/testEditor'
import { theme } from '../theme'
import { SpecStartTemplatePage } from './SpecStartTemplatePage'

const api = vi.hoisted(() => ({ getSpecStartTemplate: vi.fn(), putSpecStartTemplate: vi.fn() }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), ...api }))

const view = (o: Partial<SpecStartTemplateView> = {}): SpecStartTemplateView => ({ default: 'default {{ spec_key }}', source: 'default', template: 'default {{ spec_key }}', updated_at: null, ...o })
const wrap = () => render(<ThemeProvider theme={theme}><MemoryRouter><SpecStartTemplatePage onBack={vi.fn()} /></MemoryRouter></ThemeProvider>)

beforeEach(() => Object.values(api).forEach((f) => f.mockReset()))
let restoreRange: () => void = () => {}
beforeAll(() => { restoreRange = stubRangeRects() })
afterAll(() => restoreRange())
afterEach(cleanup)

describe('SpecStartTemplatePage', () => {
  test('saves the edited template', async () => {
    api.getSpecStartTemplate.mockResolvedValue(view())
    api.putSpecStartTemplate.mockResolvedValue(view({ source: 'database', template: 'mine {{ spec_key }}' }))
    wrap()
    expect(await editorText('Spec start prompt')).toBe('default {{ spec_key }}')
    await setEditorText('Spec start prompt', 'mine {{ spec_key }}')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.putSpecStartTemplate).toHaveBeenCalledWith('mine {{ spec_key }}'))
    expect(await screen.findByText(/Using the saved template/)).toBeTruthy()
  })

  test('previews through the orchestrator on the spec_start surface', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ rendered: 'RENDERED', error: null, variables: ['spec_key'] }), { status: 200 }))
    vi.stubGlobal('fetch', f)
    try {
      api.getSpecStartTemplate.mockResolvedValue(view())
      wrap()
      await editorText('Spec start prompt')
      await userEvent.click(within(screen.getByRole('group', { name: 'Spec start prompt' })).getByRole('button', { name: 'Preview' }))
      await waitFor(() => expect(screen.getByTestId('template-rendered').textContent).toBe('RENDERED'))
      const call = f.mock.calls.find((c) => String(c[0]).endsWith('/templates/preview'))
      expect(JSON.parse(call?.[1].body)).toEqual({ template: 'default {{ spec_key }}', surface: 'spec_start' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('reset to default saves an empty template and shows the default text', async () => {
    api.getSpecStartTemplate.mockResolvedValue(view({ source: 'database', template: 'mine' }))
    api.putSpecStartTemplate.mockResolvedValue(view())
    wrap()
    expect(await editorText('Spec start prompt')).toBe('mine')
    await userEvent.click(screen.getByRole('button', { name: 'Reset to default' }))
    await waitFor(() => expect(api.putSpecStartTemplate).toHaveBeenCalledWith(''))
    expect(await editorText('Spec start prompt')).toBe('default {{ spec_key }}')
  })
})
