import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig, resetConfig } from '../config/backends'
import { listArtifacts } from './api'

const item = { name: 'report', version: 1, sha256: 'x', size: 1, created_by: 'agent', created_at: '2026-12-01T10:00:00Z', session_id: null }

beforeEach(async () => {
  await loadConfig(async () => new Response(JSON.stringify({ backends: [{ id: 'orchestrator', label: 'O', basePath: '/api/v1' }] })))
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetConfig()
})

describe('listArtifacts', () => {
  it('returns the bare JSON array the orchestrator sends', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify([item]), { status: 200 }))
    vi.stubGlobal('fetch', f)
    await expect(listArtifacts('proj')).resolves.toEqual([item])
    expect(String(f.mock.calls[0][0])).toBe('/api/v1/projects/proj/artifacts')
  })
})
