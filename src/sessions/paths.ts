import { useLocation } from 'react-router'
import { keepProject } from '../backends/paths'

/** `/sessions` (the list), `/sessions/<slug or id>` (one session, its Chat tab) or `/sessions/<ref>/<tab>`, keeping only the `?project=` of `search`. */
export function sessionPath(ref: string | null, search = '', tab?: string): string {
  return keepProject(ref === null ? '/sessions' : `/sessions/${encodeURIComponent(ref)}${tab ? `/${tab}` : ''}`, search)
}

/** `sessionPath` bound to the current location: `to(id)` keeps the URL's `?project=`. */
export function useSessionPath(): (ref: string) => string {
  const { search } = useLocation()
  return (ref) => sessionPath(ref, search)
}
