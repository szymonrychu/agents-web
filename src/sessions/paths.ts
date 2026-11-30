import { useLocation } from 'react-router'
import { keepProject } from '../backends/paths'

/** `/sessions` (the list) or `/sessions/<slug or id>` (one session), keeping only the `?project=` of `search`. */
export function sessionPath(ref: string | null, search = ''): string {
  return keepProject(ref === null ? '/sessions' : `/sessions/${encodeURIComponent(ref)}`, search)
}

/** `sessionPath` bound to the current location: `to(id)` keeps the URL's `?project=`. */
export function useSessionPath(): (ref: string) => string {
  const { search } = useLocation()
  return (ref) => sessionPath(ref, search)
}
