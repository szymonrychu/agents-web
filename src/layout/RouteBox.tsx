import Box from '@mui/material/Box'
import type { ComponentProps } from 'react'

/** The column a section route renders its page in: fills the main area; the main area scrolls a page taller than it. */
export function RouteBox(props: Omit<ComponentProps<typeof Box>, 'sx'>) {
  return <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} {...props} />
}
