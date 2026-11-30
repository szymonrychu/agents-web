import { useLocation } from 'react-router'

/** The path of a settings section (a menu entry id): `/settings/<id>`. */
export const settingsPath = (id: string): string => `/settings/${encodeURIComponent(id)}`

/** `path` with only the `?project=` of `search` carried over, so the selected project survives in-app navigation. */
export function keepProject(path: string, search = ''): string {
  const project = new URLSearchParams(search).get('project')
  return project ? `${path}${path.includes('?') ? '&' : '?'}project=${encodeURIComponent(project)}` : path
}

/** `keepProject` bound to the current location: `to('/settings/usage')` keeps the URL's `?project=`. */
export function useProjectPath(): (path: string) => string {
  const { search } = useLocation()
  return (path) => keepProject(path, search)
}
