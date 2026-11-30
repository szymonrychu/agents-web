/** Effective spec of a session (S-128): the overridable fields with their value and where it came from. */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import type { SessionView } from '../api/client'
import { QUOTA_FIELD_LABELS } from '../usage/quotaLabels'

const COLLAPSE_AT = 200

const KIND_LABELS: Record<string, string> = { chat: 'chat room', webhook: 'webhook endpoint', cron: 'schedule' }

/** @param origin the stored origin, absent for the preset. @returns its words: preset, manual or `<kind> <ref>`. */
export function originLabel(origin: string | undefined): string {
  if (origin === undefined) return 'preset'
  if (origin === 'manual') return 'manual'
  const [, kind = '', ...ref] = origin.split(':')
  return `entrypoint: ${KIND_LABELS[kind] ?? kind} ${ref.join(':')}`.trimEnd()
}

type Obj = Record<string, unknown> | null | undefined

const pairText = (o: Obj) => Object.entries(o ?? {}).map(([k, v]) => `${k} ${String(v)}`).join(', ')

function quotaText(q: Obj): string {
  const labels: Record<string, string> = { five_hour_pct: QUOTA_FIELD_LABELS.five_hour, seven_day_pct: QUOTA_FIELD_LABELS.seven_day, seven_day_soft_pct: QUOTA_FIELD_LABELS.seven_day_soft }
  return Object.entries(q ?? {}).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${labels[k] ?? k} ${String(v)}%`).join(', ')
}

function resourcesText(r: Obj): string {
  const res = (r ?? {}) as { requests?: Obj; limits?: Obj }
  return [pairText(res.requests) && `requests ${pairText(res.requests)}`, pairText(res.limits) && `limits ${pairText(res.limits)}`].filter(Boolean).join('; ')
}

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v))

interface FieldRow { key: string; label: string; format: (v: unknown) => string; long?: boolean }

const FIELDS: FieldRow[] = [
  { key: 'replicas', label: 'Replicas', format: text },
  { key: 'max_replicas', label: 'Max replicas', format: text },
  { key: 'start_prompt', label: 'Start prompt', format: text, long: true },
  { key: 'start_prompt_append', label: 'Start prompt append', format: text, long: true },
  { key: 'model', label: 'Model', format: text },
  { key: 'effort', label: 'Effort', format: text },
  { key: 'usage_quota', label: 'Usage quota', format: (v) => quotaText(v as Obj) },
  { key: 'resources', label: 'Resources', format: (v) => resourcesText(v as Obj) },
]

function Value({ value, long }: { value: string; long?: boolean }) {
  const [open, setOpen] = useState(false)
  if (value === '') return <Typography color="text.secondary">not set</Typography>
  const collapsed = long === true && value.length > COLLAPSE_AT && !open
  return (
    <Box>
      <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{collapsed ? `${value.slice(0, COLLAPSE_AT)}...` : value}</Typography>
      {long === true && value.length > COLLAPSE_AT && (
        <Button size="small" onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show more'}</Button>
      )}
    </Box>
  )
}

export interface EffectiveSpecPanelProps {
  open: boolean
  session: SessionView
  onClose: () => void
}

/** Mount it per session. Values come from the spec snapshot (already effective); the origin from `session.overrides`. */
export function EffectiveSpecPanel({ open, session, onClose }: EffectiveSpecPanelProps) {
  const spec = session.spec as unknown as Record<string, unknown>
  const overrides = session.overrides ?? {}
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="effective-spec-title">
      <DialogTitle id="effective-spec-title">{`Effective spec of ${session.slug}`}</DialogTitle>
      <DialogContent>
        <Box component="dl" sx={{ m: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {FIELDS.map((f) => {
            const origin = overrides[f.key]
            // start_prompt_append is folded into the snapshot, so it is only known from its override.
            const raw = origin !== undefined && f.key === 'start_prompt_append' ? origin.value : spec[f.key]
            return (
              <Box key={f.key} data-testid={`spec-${f.key}`}>
                <Box component="dt" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <Typography variant="subtitle2" component="span">{f.label}</Typography>
                  <Chip size="small" variant="outlined" color={origin === undefined ? 'default' : 'primary'} label={originLabel(origin?.origin)} />
                </Box>
                <Box component="dd" sx={{ m: 0 }}><Value value={f.format(origin !== undefined ? origin.value ?? raw : raw)} long={f.long} /></Box>
              </Box>
            )
          })}
        </Box>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  )
}
