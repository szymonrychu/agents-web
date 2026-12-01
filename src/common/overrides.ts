/** Entrypoint overrides of a session spec (S-128): the form draft, its validation and the request value. */
import { ApiError } from '../api/client'
import { intIn, pairs } from '../sessions/sessionSpecForm'
import { QUOTA_FIELD_LABELS } from '../usage/quotaLabels'

/** The whitelisted keys; structurally compatible with each backend's generated SessionOverrides. */
export interface Overrides {
  replicas?: number
  max_replicas?: number
  start_prompt?: string
  start_prompt_append?: string
  model?: string
  effort?: string
  /** Where the session asks the user (S-181); the room create and manual create dialogs show it (RoomDrawer, NewSessionDialog). */
  questions?: 'tasks' | 'chat'
  usage_quota?: { five_hour_pct?: number; seven_day_pct?: number; seven_day_soft_pct?: number }
  resources?: { requests: Record<string, string>; limits: Record<string, string> }
}

/** What the user typed: blank means inherit, except `noStartPrompt`, which sends an empty start prompt. */
export interface OverridesDraft {
  replicas: string
  maxReplicas: string
  startPrompt: string
  noStartPrompt: boolean
  startPromptAppend: string
  model: string
  effort: string
  questions: string
  quotaFiveHour: string
  quotaSevenDay: string
  quotaSevenDaySoft: string
  cpuRequest: string
  memRequest: string
  cpuLimit: string
  memLimit: string
}

export type DraftErrors = Partial<Record<keyof OverridesDraft, string>>

export const EMPTY_DRAFT: OverridesDraft = {
  replicas: '', maxReplicas: '', startPrompt: '', noStartPrompt: false, startPromptAppend: '', model: '', effort: '', questions: '',
  quotaFiveHour: '', quotaSevenDay: '', quotaSevenDaySoft: '', cpuRequest: '', memRequest: '', cpuLimit: '', memLimit: '',
}

export const text = (n: number | string | null | undefined): string => (n === null || n === undefined ? '' : String(n))

const quotaDraft = (q: Overrides['usage_quota']) => ({
  quotaFiveHour: text(q?.five_hour_pct), quotaSevenDay: text(q?.seven_day_pct), quotaSevenDaySoft: text(q?.seven_day_soft_pct),
})

const resourcesDraft = (r: Overrides['resources']) => ({
  cpuRequest: r?.requests?.cpu ?? '', memRequest: r?.requests?.memory ?? '', cpuLimit: r?.limits?.cpu ?? '', memLimit: r?.limits?.memory ?? '',
})

/** @param value the stored overrides, or null. @returns the form draft that round-trips it. */
export function draftFromOverrides(value: Overrides | null | undefined): OverridesDraft {
  const v = value ?? {}
  return {
    replicas: text(v.replicas), maxReplicas: text(v.max_replicas),
    startPrompt: v.start_prompt ?? '', noStartPrompt: v.start_prompt === '', startPromptAppend: v.start_prompt_append ?? '',
    model: v.model ?? '', effort: v.effort ?? '', questions: v.questions ?? '', ...quotaDraft(v.usage_quota), ...resourcesDraft(v.resources),
  }
}

const INT_FIELDS: { key: keyof OverridesDraft; label: string; min: number; max: number }[] = [
  { key: 'replicas', label: 'Replicas', min: 1, max: 1000 },
  { key: 'maxReplicas', label: 'Max replicas', min: 1, max: 1000 },
  { key: 'quotaFiveHour', label: QUOTA_FIELD_LABELS.five_hour, min: 1, max: 100 },
  { key: 'quotaSevenDay', label: QUOTA_FIELD_LABELS.seven_day, min: 1, max: 100 },
  { key: 'quotaSevenDaySoft', label: QUOTA_FIELD_LABELS.seven_day_soft, min: 1, max: 100 },
]

/** @param d the draft. @returns the message of each malformed field; blank fields are fine. */
export function draftErrors(d: OverridesDraft): DraftErrors {
  const errors: DraftErrors = {}
  for (const { key, label, min, max } of INT_FIELDS) {
    const raw = d[key] as string
    if (raw.trim() !== '') errors[key] = intIn(raw, min, max, label)
  }
  return Object.fromEntries(Object.entries(errors).filter(([, m]) => m !== undefined)) as DraftErrors
}

const quotaFromDraft = (d: OverridesDraft): NonNullable<Overrides['usage_quota']> => ({
  ...(d.quotaFiveHour.trim() && { five_hour_pct: Number(d.quotaFiveHour) }),
  ...(d.quotaSevenDay.trim() && { seven_day_pct: Number(d.quotaSevenDay) }),
  ...(d.quotaSevenDaySoft.trim() && { seven_day_soft_pct: Number(d.quotaSevenDaySoft) }),
})

/** @param d the draft. @returns the request value with only the fields the user set, or null when nothing is set. */
export function overridesFromDraft(d: OverridesDraft): Overrides | null {
  const out: Overrides = {}
  const str = (s: string) => (s.trim() === '' ? undefined : s.trim())
  if (str(d.replicas)) out.replicas = Number(d.replicas)
  if (str(d.maxReplicas)) out.max_replicas = Number(d.maxReplicas)
  if (d.noStartPrompt) out.start_prompt = ''
  else if (d.startPrompt !== '') out.start_prompt = d.startPrompt
  if (d.startPromptAppend !== '') out.start_prompt_append = d.startPromptAppend
  if (str(d.model)) out.model = str(d.model)
  if (str(d.effort)) out.effort = str(d.effort)
  if (d.questions === 'tasks' || d.questions === 'chat') out.questions = d.questions
  const quota = quotaFromDraft(d)
  if (Object.keys(quota).length > 0) out.usage_quota = quota
  const requests = pairs(d.cpuRequest, d.memRequest)
  const limits = pairs(d.cpuLimit, d.memLimit)
  if (Object.keys(requests).length + Object.keys(limits).length > 0) out.resources = { requests, limits }
  return Object.keys(out).length > 0 ? out : null
}

/** @param value an overrides object read from a view (typed as a free map). @returns it as Overrides, or null when empty. */
export function overridesOf(value: Record<string, unknown> | null | undefined): Overrides | null {
  return value && Object.keys(value).length > 0 ? (value as Overrides) : null
}

const canon = (v: unknown): unknown => {
  if (Array.isArray(v) || v === null || typeof v !== 'object') return v
  const entries = Object.entries(v)
    .filter(([, x]) => x !== null && x !== undefined)
    .map(([k, x]) => [k, canon(x)] as const)
    .filter(([, x]) => !(x !== null && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 0))
    .sort(([a], [b]) => (a < b ? -1 : 1))
  return Object.fromEntries(entries)
}

/** @returns the overrides without null or empty values (an empty `start_prompt` string is kept), keys in canonical order; null when nothing is left. */
export function normalizeOverrides(value: Overrides | null | undefined): Overrides | null {
  const c = canon(value ?? {}) as Overrides
  return Object.keys(c).length > 0 ? c : null
}

/** @returns whether two overrides values mean the same, whatever their empties and key order. */
export const sameOverrides = (a: Overrides | null | undefined, b: Overrides | null | undefined): boolean =>
  JSON.stringify(normalizeOverrides(a)) === JSON.stringify(normalizeOverrides(b))

const OVERRIDE_CODES = ['override_field_not_allowed', 'override_not_tighter', 'overrides_replicas_above_max']
/** The top-level keys the editor shows an error for. */
const RENDERED = ['replicas', 'max_replicas', 'start_prompt', 'start_prompt_append', 'model', 'effort', 'questions', 'usage_quota', 'resources']

/**
 * Backend refusals of overrides as field errors: the key is the top-level overrides key, `''` is a refusal naming no
 * field the editor shows (those go to its general alert, never lost).
 * @param e a thrown error. @param sent the overrides that were sent; `overrides_replicas_above_max` names no field, so it lands on the replica fields that were set.
 * @returns null when it is not an overrides refusal.
 */
export function overrideFieldErrors(e: unknown, sent?: Overrides | null): Record<string, string> | null {
  if (!(e instanceof ApiError) || !OVERRIDE_CODES.includes(e.code)) return null
  const named = Array.isArray(e.details.fields) ? (e.details.fields as unknown[]).map((f) => String(f).split('.')[0]) : []
  const fields = e.code === 'overrides_replicas_above_max' ? (['replicas', 'max_replicas'] as const).filter((k) => sent?.[k] !== undefined) : named
  const message = `${e.code}: ${e.message}`
  const targets = fields.map((f) => (RENDERED.includes(f) ? f : ''))
  return Object.fromEntries((targets.length > 0 ? targets : ['']).map((f) => [f, message]))
}
