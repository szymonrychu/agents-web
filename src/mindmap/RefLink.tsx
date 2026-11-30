/** A task (`T-n`) or spec (`S-n`) key as a link to its taskboard page; any other text stays plain. */
import { ProjectLink } from '../backends/ProjectLink'
import { specPath } from '../specs/paths'
import { taskPath } from '../tasks/paths'

export function RefLink({ refKey }: { refKey: string }) {
  if (/^T-[1-9][0-9]*$/.test(refKey)) return <ProjectLink to={taskPath(refKey)}>{refKey}</ProjectLink>
  if (/^S-[1-9][0-9]*$/.test(refKey)) return <ProjectLink to={specPath(refKey)}>{refKey}</ProjectLink>
  return <>{refKey}</>
}
