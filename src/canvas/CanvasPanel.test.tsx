// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { SessionView } from '../api/client'
import { loadConfig, resetConfig } from '../config/backends'
import { CanvasPanel } from './CanvasPanel'

const h = vi.hoisted(() => ({ list: vi.fn(), post: vi.fn(), onEvent: undefined as undefined | ((d: unknown) => void) }))
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), listArtifacts: h.list }))
vi.mock('../api/client', async (orig) => ({ ...(await orig<typeof import('../api/client')>()), postMessage: h.post }))
vi.mock('../api/stream', () => ({ openStream: (_u: string, o: { onEvent: (d: unknown) => void }) => { h.onEvent = o.onEvent; return { close: () => {} } } }))

const meta = (name: string, version: number, created_at: string) => ({ name, version, sha256: 'x', size: 1, created_by: 'agent', created_at })
const session = { id: 's1', project: 'proj' } as SessionView
const v1 = meta('report', 1, '2026-12-01T10:00:00Z')
const v2 = meta('report', 2, '2026-12-02T10:00:00Z')
const frame = () => screen.getByTitle(/report/) as HTMLIFrameElement
const url = (v: number) => `/api/v1/projects/proj/artifacts/report/${v}`

beforeEach(async () => {
  await loadConfig(async () => new Response(JSON.stringify({ backends: [{ id: 'orchestrator', label: 'O', basePath: '/api/v1' }] })))
  h.list.mockResolvedValue([v1, v2])
})
afterEach(() => {
  cleanup()
  resetConfig()
  vi.clearAllMocks()
})

describe('CanvasPanel', () => {
  test('shows the newest version in a sandboxed frame and an older one on selection', async () => {
    render(<CanvasPanel session={session} />)
    await waitFor(() => expect(frame().getAttribute('src')).toBe(url(2)))
    expect(frame().getAttribute('sandbox')).toBe('allow-scripts allow-modals allow-downloads')
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Version' }))
    fireEvent.click(await screen.findByRole('option', { name: /^v1 / }))
    expect(frame().getAttribute('src')).toBe(url(1))
  })

  test('an artifact event refreshes the list and jumps to the new version', async () => {
    h.list.mockResolvedValueOnce([v1])
    render(<CanvasPanel session={session} />)
    await waitFor(() => expect(frame().getAttribute('src')).toBe(url(1)))
    h.onEvent?.({ name: 'report', version: 2, project: 'proj' })
    await waitFor(() => expect(frame().getAttribute('src')).toBe(url(2)))
    expect(h.list).toHaveBeenCalledTimes(2)
  })

  test('an event for a name not yet listed keeps the current view until the refetch lands', async () => {
    const note = meta('notes', 1, '2026-12-03T10:00:00Z')
    let release: (a: unknown[]) => void = () => {}
    h.list.mockResolvedValueOnce([v1])
    render(<CanvasPanel session={session} />)
    await waitFor(() => expect(frame().getAttribute('src')).toBe(url(1)))
    h.list.mockReturnValueOnce(new Promise((r) => { release = r }))
    h.onEvent?.({ name: 'notes', version: 1, project: 'proj' })
    await waitFor(() => expect(h.list).toHaveBeenCalledTimes(2))
    expect(frame().getAttribute('src')).toBe(url(1))
    release([v1, note])
    await waitFor(() => expect(screen.getByTitle(/notes/).getAttribute('src')).toBe('/api/v1/projects/proj/artifacts/notes/1'))
  })

  test('the prompt box sends the prefixed text as a user turn', async () => {
    h.post.mockResolvedValue({})
    render(<CanvasPanel session={session} />)
    await screen.findByTitle(/report/)
    fireEvent.change(screen.getByRole('textbox', { name: 'Instruction' }), { target: { value: 'make it blue' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(h.post).toHaveBeenCalledWith('s1', { text: '[canvas report v2] make it blue', lane: 'regular' }))
  })

  test('export buttons post to the frame and download links the version', async () => {
    render(<CanvasPanel session={session} />)
    await screen.findByTitle(/report/)
    const post = vi.spyOn(frame().contentWindow as Window, 'postMessage')
    fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export PNG' }))
    expect(post.mock.calls.map((c) => c[0])).toEqual(['print', 'png'])
    const dl = screen.getByRole('link', { name: 'Download HTML' })
    expect(dl.getAttribute('href')).toBe(url(2))
    expect(dl.getAttribute('download')).toBe('report-v2.html')
  })

  test('an empty gallery says how artifacts are published', async () => {
    h.list.mockResolvedValue([])
    render(<CanvasPanel session={session} />)
    expect(await screen.findByText(/orchestrator_artifact/)).toBeTruthy()
  })

  test('a failed list shows the error instead of a frame', async () => {
    h.list.mockRejectedValue(new Error('Session expired'))
    render(<CanvasPanel session={session} />)
    expect(await screen.findByText(/Session expired/)).toBeTruthy()
  })
})
