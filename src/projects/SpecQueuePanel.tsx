/** Autostart limits and the reorderable start queue of one project. */
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useEffect, useState } from 'react'
import { Link as RouterLink } from 'react-router'
import { ApiError, listPresets } from '../api/client'
import type { PresetView } from '../api/client'
import { useProjectPath } from '../backends/paths'
import { specPath } from '../specs/paths'
import { formatAge, useNow } from '../chat/agentAge'
import { ConfirmDialog } from '../layout/ConfirmDialog'
import { ResponsiveTable, type Column } from '../layout/ResponsiveTable'
import type { RowAction } from '../layout/RowActions'
import { useLayout } from '../layout/useLayout'
import { FormError, usePoll } from '../triggers'
import { moveQueued, listSpecQueue, putAutostart, removeQueued, STATE_TEXT } from './autostartApi'
import type { ProjectQueue, QueueItem } from './autostartApi'


const POLL_MS = 10_000
const CHANGED = 'changed meanwhile, reloaded'

const OFF = (project: string): ProjectQueue => ({ project, max_active_sessions: null, max_usage_pct: null, enabled: false, preset_id: null, state: 'off', items: [] })
const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)))
const show = (n: number | null) => (n === null ? '' : String(n))

/** Empty is unset (null); anything else must be a whole number in range or it is invalid (undefined). */
function parseLimit(text: string, max: number): number | null | undefined {
  if (text.trim() === '') return null
  const n = Number(text)
  return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined
}

/** Off with both limits kept reads plain "autostart off"; off without limits asks for them. */
const stateText = (q: ProjectQueue) => (!q.enabled && q.state === 'off' && q.max_active_sessions !== null && q.max_usage_pct !== null ? 'autostart off' : STATE_TEXT[q.state])

/** The project's default preset: a select over the presets of that project, plus None. */
function DefaultPresetSelect({ project, value, disabled, onChange }: { project: string; value: string | null; disabled: boolean; onChange: (presetId: string | null) => void }) {
  const [presets, setPresets] = useState<PresetView[]>([])
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<{ project: string; error: Error } | null>(null)
  useEffect(() => {
    let cancelled = false
    listPresets(project)
      .then((list) => {
        if (cancelled) return
        setPresets(list)
        setLoadedFor(project)
      })
      .catch((e) => {
        if (!cancelled) setLoadError({ project, error: asError(e) })
      })
    return () => {
      cancelled = true
    }
  }, [project])
  const loaded = loadedFor === project
  const known = value !== null && presets.some((p) => p.id === value)
  const failed = loadError !== null && loadError.project === project ? loadError.error : null
  const unverified = failed !== null && value !== null
  return (
    <TextField
      select
      size="small"
      label="Default preset"
      value={known || unverified ? value : ''}
      disabled={disabled}
      error={failed !== null}
      helperText={failed !== null ? `Could not load presets: ${failed.message}` : loaded && value !== null && !known ? 'Stored preset is not in this project' : 'Started specs use this preset'}
      sx={{ minWidth: 200 }}
      onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
    >
      <MenuItem value="">None</MenuItem>
      {unverified && <MenuItem value={value}>Stored preset (list unavailable)</MenuItem>}
      {presets.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
    </TextField>
  )
}

export function SpecQueuePanel({ project }: { project: string }) {
  const { data, error, refresh } = usePoll(async () => (await listSpecQueue(project)).find((q) => q.project === project) ?? OFF(project), POLL_MS, [project])
  const now = useNow()
  const phone = useLayout() === 'phone'
  const withProject = useProjectPath()
  const [sessions, setSessions] = useState<string | null>(null)
  const [usage, setUsage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<Error | null>(null)
  const [dragged, setDragged] = useState<number | null>(null)
  const [removing, setRemoving] = useState<QueueItem | null>(null)

  const queue = data ?? OFF(project)
  const items = [...queue.items].sort((a, b) => a.position - b.position)
  const sessionsText = sessions ?? show(queue.max_active_sessions)
  const usageText = usage ?? show(queue.max_usage_pct)
  const sessionsValue = parseLimit(sessionsText, 1000)
  const usageValue = parseLimit(usageText, 100)

  /** Run one guarded call; a 409 not_queued means the row left the queue meanwhile. */
  const guarded = async (call: () => Promise<unknown>) => {
    setBusy(true)
    setNotice(null)
    setActionError(null)
    try {
      await call()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === 'not_queued') setNotice(CHANGED)
      else setActionError(asError(e))
    }
    await refresh().catch(() => {})
    setBusy(false)
  }

  const move = (item: QueueItem, to: { position: number } | { before: number }) => guarded(() => moveQueued(item.id, to))
  const save = () =>
    guarded(async () => {
      await putAutostart(project, { max_active_sessions: sessionsValue ?? null, max_usage_pct: usageValue ?? null })
      setSessions(null)
      setUsage(null)
    })
  /** Flip autostart on or off with the stored limits; unsaved edits in the fields are not sent. */
  const toggle = (enabled: boolean) =>
    guarded(() => putAutostart(project, { max_active_sessions: queue.max_active_sessions, max_usage_pct: queue.max_usage_pct, enabled }))
  /** Save the project's default preset with the stored limits; '' clears it. */
  const setPreset = (presetId: string | null) =>
    guarded(() => putAutostart(project, { max_active_sessions: queue.max_active_sessions, max_usage_pct: queue.max_usage_pct, preset_id: presetId }))
  const confirmRemove = () => {
    const item = removing
    setRemoving(null)
    if (item) void guarded(() => removeQueued(item.id))
  }
  const dropOn = (target: QueueItem) => {
    const id = dragged
    setDragged(null)
    const item = items.find((i) => i.id === id)
    if (item && item.id !== target.id) void move(item, { before: target.id })
  }
  const dropAtEnd = () => {
    const id = dragged
    setDragged(null)
    const item = items.find((i) => i.id === id)
    if (item) void move(item, { position: items.length })
  }

  const actions = (item: QueueItem): RowAction[] => [
    { label: 'Move up', ariaLabel: `Move ${item.spec} up`, disabled: busy || item.id === items[0]?.id, onClick: () => void move(item, { position: item.position - 1 }) },
    { label: 'Move down', ariaLabel: `Move ${item.spec} down`, disabled: busy || item.id === items[items.length - 1]?.id, onClick: () => void move(item, { position: item.position + 1 }) },
    { label: 'Remove', ariaLabel: `Remove ${item.spec}`, color: 'error', disabled: busy, onClick: () => setRemoving(item) },
  ]
  const columns: Column<QueueItem>[] = [
    { key: 'position', label: '#', role: 'meta', render: (item) => item.position },
    { key: 'spec', label: 'Spec', role: 'primary', render: (item) => <RouterLink to={withProject(specPath(item.spec))}>{item.spec}</RouterLink> },
    { key: 'title', label: 'Title', role: 'secondary', render: (item) => item.title },
    { key: 'queued', label: 'Queued', role: 'meta', render: (item) => `${formatAge(now - Date.parse(item.created_at))} ago` },
  ]

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, py: 1 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <TextField
          size="small"
          type="number"
          label="Max active sessions"
          value={sessionsText}
          error={sessionsValue === undefined}
          helperText="1 to 1000, empty to unset"
          slotProps={{ htmlInput: { min: 1, max: 1000 } }}
          onChange={(e) => setSessions(e.target.value)}
        />
        <TextField
          size="small"
          type="number"
          label="Max usage %"
          value={usageText}
          error={usageValue === undefined}
          helperText="1 to 100, empty to unset"
          slotProps={{ htmlInput: { min: 1, max: 100 } }}
          onChange={(e) => setUsage(e.target.value)}
        />
        <Button variant="contained" disabled={busy || sessionsValue === undefined || usageValue === undefined} onClick={() => void save()}>Save</Button>
        <DefaultPresetSelect project={project} value={queue.preset_id} disabled={busy} onChange={(id) => void setPreset(id)} />
        <FormControlLabel
          sx={{ alignSelf: 'center', m: 0 }}
          label="Autostart"
          control={<Switch checked={queue.enabled} disabled={busy} onChange={(e) => void toggle(e.target.checked)} />}
        />
        <Typography color="text.secondary" sx={{ alignSelf: 'center' }}>{stateText(queue)}</Typography>
      </Box>
      <FormError error={error} />
      <FormError error={actionError} />
      {notice && <Alert severity="warning">{notice}</Alert>}
      <ResponsiveTable
        rows={items}
        columns={columns}
        rowKey={(item) => String(item.id)}
        ariaLabel="Spec queue"
        cardLabel={(item) => `Queued ${item.spec}`}
        actions={actions}
        empty={<Typography color="text.secondary">Queue is empty</Typography>}
        rowProps={(item) => ({
          hover: true,
          draggable: !busy,
          onDragStart: () => setDragged(item.id),
          onDragEnd: () => setDragged(null),
          onDragOver: (e) => e.preventDefault(),
          onDrop: (e) => {
            e.preventDefault()
            dropOn(item)
          },
          sx: { cursor: busy ? 'default' : 'grab' },
        })}
      />
      {items.length > 0 && !phone && dragged !== null && (
        <Box onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); dropAtEnd() }}>
          <Typography color="text.secondary">Drop here to move to the end</Typography>
        </Box>
      )}
      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.spec ?? ''} from the queue?`}
        body="The spec stays approved but will not start automatically."
        confirmLabel="Remove"
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </Box>
  )
}
