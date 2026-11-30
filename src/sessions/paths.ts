import { keepProject } from '../backends/paths'

/** `/sessions` (the list) or `/sessions/<slug or id>` (one session), keeping only the `?project=` of `search`. */
export function sessionPath(ref: string | null, search = ''): string {
  return keepProject(ref === null ? '/sessions' : `/sessions/${encodeURIComponent(ref)}`, search)
}
