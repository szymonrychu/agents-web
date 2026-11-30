/** The state every overrides form keeps next to its editor: the value, its validity and the backend's refusal. */
import { useCallback, useState } from 'react'
import { overrideFieldErrors } from './overrides'
import type { Overrides } from './overrides'

export interface OverridesField {
  value: Overrides | null
  valid: boolean
  /** Backend refusals by top-level overrides key, for the editor's `serverErrors`. */
  errors: Record<string, string> | null
  /** The editor's `onChange`; an edit drops the shown refusal. */
  onChange: (value: Overrides | null, valid: boolean) => void
  /** @returns true (and shows it in the editor) when `e` is an overrides refusal, else false. */
  handleError: (e: unknown) => boolean
  clearErrors: () => void
  /** Replaces the value, e.g. with what the server stored. */
  reset: (value: Overrides | null) => void
}

export function useOverridesField(initial: Overrides | null = null): OverridesField {
  const [state, setState] = useState({ value: initial, valid: true, errors: null as Record<string, string> | null })
  const onChange = useCallback((value: Overrides | null, valid: boolean) => setState({ value, valid, errors: null }), [])
  const clearErrors = useCallback(() => setState((s) => ({ ...s, errors: null })), [])
  const reset = useCallback((value: Overrides | null) => setState({ value, valid: true, errors: null }), [])
  const handleError = (e: unknown) => {
    const errors = overrideFieldErrors(e, state.value)
    if (errors) setState((s) => ({ ...s, errors }))
    return errors !== null
  }
  return { ...state, onChange, handleError, clearErrors, reset }
}
