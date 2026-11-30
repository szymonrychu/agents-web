import Link, { type LinkProps } from '@mui/material/Link'
import { Link as RouterLink } from 'react-router'
import { useProjectPath } from './paths'

/** An in-app link (MUI Link over the router's) to `to` with the URL's `?project=` carried over; usable inside table cell renders. */
export function ProjectLink({ to, ...rest }: Omit<LinkProps, 'href'> & { to: string }) {
  const withProject = useProjectPath()
  return <Link component={RouterLink} to={withProject(to)} {...rest} />
}
