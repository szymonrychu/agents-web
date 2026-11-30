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
import type { components } from '../api/schema'
import { text } from '../common/overrides'
import { preview } from '../common/preview'
import { WINDOW_NAMES } from '../usage/quotaLabels'

const COLLAPSE_AT = 200

const KIND_LABELS: Record<string, string> = { chat: 'chat room', webhook: 'webhook endpoint', cron: 'schedule' }

/** @param origin the stored origin, absent for the preset. @returns its words: preset, manual, `<kind> <ref>`, or an unknown origin verbatim. */
export function originLabel(origin: string | undefined): string {
  if (origin === undefined) return 'preset'
  if (origin === 'manual') return 'manual'
  const [prefix, kind = '', ...ref] = origin.split(':')
  if (prefix !== 'entrypoint' || kind === '') return origin
  return `entrypoint: ${KIND_LABELS[kind] ?? kind} ${ref.join(':')}`.trimEnd()
}

type Quota = components['schemas']['UsageQuota']
type Resources = components['schemas']['Resources']

const pairText = (o: Record<string, string> | undefined) => Object.entries(o ?? {}).map(([k, v]) => `${k} ${v}`).join(', ')

function quotaText(q: Quota | null | undefined): string {
  const parts: [string, number | null | undefined][] = [
    [WINDOW_NAMES.five_hour, q?.five_hour_pct],
    [`${WINDOW_NAMES.seven_day} hard`, q?.seven_day_pct],
    [`${WINDOW_NAMES.seven_day} soft`, q?.seven_day_soft_pct],
  ]
  const shown = parts.filter(([, v]) => v !== null && v !== undefined).map(([label, v]) => `${label} ${v}%`)
  return shown.length > 0 ? shown.join(', ') : 'deploy default'
}

function resourcesText(r: Resources | null | undefined): string {
  return [pairText(r?.requests) && `requests ${pairText(r?.requests)}`, pairText(r?.limits) && `limits ${pairText(r?.limits)}`].filter(Boolean).join('; ')
}

interface FieldRow {
  key: string
  label: string
  value: (s: SessionView) => string
  /** The override keys whose origin this row shows. */
  origins?: string[]
  long?: boolean
}

const FIELDS: FieldRow[] = [
  { key: 'replicas', label: 'Replicas', value: (s) => text(s.spec.replicas) },
  { key: 'max_replicas', label: 'Max replicas', value: (s) => text(s.max_replicas) },
  { key: 'start_prompt', label: 'Start prompt', value: (s) => text(s.spec.start_prompt), origins: ['start_prompt', 'start_prompt_append'], long: true },
  { key: 'model', label: 'Model', value: (s) => text(s.spec.model) },
  { key: 'effort', label: 'Effort', value: (s) => text(s.spec.effort) },
  { key: 'usage_quota', label: 'Usage quota', value: (s) => quotaText(s.spec.usage_quota) },
  { key: 'resources', label: 'Resources', value: (s) => resourcesText(s.spec.resources) },
]

/** The origin words of a row; the start prompt row names its base and its appended part (the snapshot holds the joined text). */
function rowOrigin(f: FieldRow, overrides: NonNullable<SessionView['overrides']>): string {
  const base = originLabel(overrides[f.key]?.origin)
  const append = overrides.start_prompt_append
  return f.key === 'start_prompt' && append !== undefined ? `${base} + append (${originLabel(append.origin)})` : base
}

function Value({ value, long }: { value: string; long?: boolean }) {
  const [open, setOpen] = useState(false)
  if (value === '') return <Typography color="text.secondary">not set</Typography>
  const collapsed = long === true && value.length > COLLAPSE_AT && !open
  return (
    <Box>
      <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{collapsed ? preview(value, COLLAPSE_AT) : value}</Typography>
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

/** Mount it per session. Values come from the session's effective snapshot only; `session.overrides` just labels where a field came from. */
export function EffectiveSpecPanel({ open, session, onClose }: EffectiveSpecPanelProps) {
  const overrides = session.overrides ?? {}
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="effective-spec-title">
      <DialogTitle id="effective-spec-title">{`Effective spec of ${session.slug}`}</DialogTitle>
      <DialogContent>
        <Box component="dl" sx={{ m: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {FIELDS.map((f) => {
            const overridden = (f.origins ?? [f.key]).some((k) => overrides[k] !== undefined)
            return (
              <Box key={f.key} data-testid={`spec-${f.key}`}>
                <Box component="dt" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <Typography variant="subtitle2" component="span">{f.label}</Typography>
                  <Chip size="small" variant="outlined" color={overridden ? 'primary' : 'default'} label={rowOrigin(f, overrides)} />
                </Box>
                <Box component="dd" sx={{ m: 0 }}><Value value={f.value(session)} long={f.long} /></Box>
              </Box>
            )
          })}
        </Box>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  )
}
