import { usePoll } from '../triggers'
import { getCurrent, usageEnabled, type CurrentView } from './api'

/** Same cadence as the Usage page. */
const POLL_MS = 60_000

/** The newest plan usage readings, polled; undefined when usage is disabled, failed or has not loaded yet. */
export function useCurrentUsage(): CurrentView | undefined {
  const enabled = usageEnabled()
  const { data } = usePoll(() => (enabled ? getCurrent() : Promise.resolve(undefined)), POLL_MS, [enabled])
  return data
}
