/**
 * `/sessions` (the list) or `/sessions/<slug or id>` (one session). Only the `?project=` of `search` is carried
 * over, so the selected project survives the navigation and nothing else leaks into the new path.
 */
export function sessionPath(ref: string | null, search = ''): string {
  const project = new URLSearchParams(search).get('project')
  const path = ref === null ? '/sessions' : `/sessions/${encodeURIComponent(ref)}`
  return project ? `${path}?project=${encodeURIComponent(project)}` : path
}
