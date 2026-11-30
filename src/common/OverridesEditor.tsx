/** One field per overridable session key: blank inherits the preset, whose value shows as the placeholder. */
import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { listPresets } from '../api/client'
import { QUOTA_FIELD_LABELS } from '../usage/quotaLabels'
import { draftErrors, draftFromOverrides, overridesFromDraft } from './overrides'
import type { Overrides, OverridesDraft } from './overrides'

export interface OverridesEditorProps {
  value: Overrides | null
  /** The raw spec of the preset the session starts from; its values are the placeholders. */
  presetSpec?: Record<string, unknown> | null
  /** Called on every edit with the request value (null when nothing is set) and whether every field is well formed. */
  onChange: (value: Overrides | null, valid: boolean) => void
  /** Backend refusals by top-level overrides key; `''` is one naming no field. */
  serverErrors?: Record<string, string> | null
  disabled?: boolean
}

/** The raw spec of a preset, for the placeholders; null while unknown. */
export function usePresetSpec(presetId: string | null | undefined): Record<string, unknown> | null {
  const [found, setFound] = useState<{ id: string; spec: Record<string, unknown> | null } | null>(null)
  useEffect(() => {
    if (!presetId) return
    let live = true
    listPresets().then((all) => { if (live) setFound({ id: presetId, spec: all.find((p) => p.id === presetId)?.spec ?? null }) }, () => {})
    return () => { live = false }
  }, [presetId])
  return found && found.id === presetId ? found.spec : null
}

const at = (spec: Record<string, unknown> | null | undefined, ...path: string[]): string | undefined => {
  let cur: unknown = spec
  for (const key of path) cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[key] : undefined
  return cur === undefined || cur === null ? undefined : String(cur)
}

export function OverridesEditor({ value, presetSpec, onChange, serverErrors, disabled }: OverridesEditorProps) {
  const [draft, setDraft] = useState<OverridesDraft>(() => draftFromOverrides(value))
  const errors = draftErrors(draft)
  const set = (patch: Partial<OverridesDraft>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    onChange(overridesFromDraft(next), Object.keys(draftErrors(next)).length === 0)
  }
  const field = (key: keyof OverridesDraft, label: string, path: string[], opts: { server?: string; multiline?: boolean } = {}) => {
    const { server = '-', multiline = false } = opts
    return (
    <TextField
      size="small" label={label} value={draft[key] as string} disabled={disabled || (key === 'startPrompt' && draft.noStartPrompt)}
      onChange={(e) => set({ [key]: e.target.value })} multiline={multiline} minRows={multiline ? 2 : undefined}
      placeholder={at(presetSpec, ...path)} error={Boolean(errors[key] ?? serverErrors?.[server])} helperText={errors[key] ?? serverErrors?.[server]}
      slotProps={{ inputLabel: { shrink: true } }} fullWidth
    />
    )
  }
  return (
    <Box component="fieldset" sx={{ m: 0, p: 2, border: 1, borderColor: 'divider', borderRadius: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Typography component="legend" variant="subtitle2">Overrides</Typography>
      <Typography variant="caption" color="text.secondary">Blank fields inherit the preset; its value is shown as the hint. Applied when a new session is created.</Typography>
      {serverErrors?.[''] && <Alert severity="error">{serverErrors['']}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        {field('replicas', 'Replicas', ['replicas'], { server: 'replicas' })}
        {field('maxReplicas', 'Max replicas', ['max_replicas'], { server: 'max_replicas' })}
        {field('model', 'Model', ['model'], { server: 'model' })}
        {field('effort', 'Effort', ['effort'], { server: 'effort' })}
      </Box>
      {field('startPrompt', 'Start prompt', ['start_prompt'], { server: 'start_prompt', multiline: true })}
      <FormControlLabel
        control={<Checkbox size="small" checked={draft.noStartPrompt} disabled={disabled} onChange={(e) => set({ noStartPrompt: e.target.checked })} />}
        label="No start prompt"
      />
      {field('startPromptAppend', 'Start prompt append', [], { server: 'start_prompt_append', multiline: true })}
      <Typography variant="caption" color="text.secondary">Usage quota</Typography>
      {serverErrors?.usage_quota && <Alert severity="error">{serverErrors.usage_quota}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2 }}>
        {field('quotaFiveHour', QUOTA_FIELD_LABELS.five_hour, ['usage_quota', 'five_hour_pct'])}
        {field('quotaSevenDay', QUOTA_FIELD_LABELS.seven_day, ['usage_quota', 'seven_day_pct'])}
        {field('quotaSevenDaySoft', QUOTA_FIELD_LABELS.seven_day_soft, ['usage_quota', 'seven_day_soft_pct'])}
      </Box>
      <Typography variant="caption" color="text.secondary">Resources</Typography>
      {serverErrors?.resources && <Alert severity="error">{serverErrors.resources}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        {field('cpuRequest', 'CPU request', ['resources', 'requests', 'cpu'])}
        {field('cpuLimit', 'CPU limit', ['resources', 'limits', 'cpu'])}
        {field('memRequest', 'Memory request', ['resources', 'requests', 'memory'])}
        {field('memLimit', 'Memory limit', ['resources', 'limits', 'memory'])}
      </Box>
    </Box>
  )
}
