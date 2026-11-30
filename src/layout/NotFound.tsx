import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

/** What a section shows for a path or id it does not know, so a page is never blank. */
export function NotFound() {
  return (
    <Box data-testid="not-found">
      <Typography color="text.secondary">Not found</Typography>
    </Box>
  )
}
