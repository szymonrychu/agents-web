import { useCallback, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { ProjectLink } from '../backends/ProjectLink'
import { FormError } from '../triggers'
import { taskPath } from '../tasks/paths'
import { approvalPath } from './paths'
import { listApprovals, type Approval } from './api'

const PAGE = 20

const verdict = (a: Approval) =>
  a.status === 'answered' ? (a.answer?.label ?? 'Answered') : a.status === 'withdrawn' ? 'Withdrawn' : 'Expired'

const line = (a: Approval) => {
  const via = a.answered_via ? ` via ${a.answered_via}` : ''
  return `D-${a.id}: ${verdict(a)}${via} - ${new Date(a.answered_at ?? a.created_at).toLocaleString()}`
}

/** Closed approvals, newest first, paged with Load more; `reloadKey` change restarts from the first page. */
export function RecentApprovals({ reloadKey }: { reloadKey: number }) {
  const [items, setItems] = useState<Approval[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)

  const load = useCallback(async (after: string | null) => {
    try {
      const r = await listApprovals({ status: 'closed', limit: PAGE, ...(after ? { cursor: after } : {}) })
      setItems((prev) => (after ? [...prev, ...r.items] : r.items))
      setCursor(r.next_cursor ?? null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the first page on mount and after an answer
    void load(null)
  }, [load, reloadKey])

  return (
    <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Typography variant="subtitle1" component="h2">Recent</Typography>
      <FormError error={error} />
      {items.map((a) => (
        <Box key={a.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography>{line(a)}</Typography>
          <ProjectLink to={taskPath(a.task_key)}>{a.task_title}</ProjectLink>
          <ProjectLink to={approvalPath(a.id)} aria-label={`Open D-${a.id}`}>Open</ProjectLink>
        </Box>
      ))}
      {cursor && (
        <Box>
          <Button variant="outlined" onClick={() => void load(cursor)}>Load more</Button>
        </Box>
      )}
    </Box>
  )
}
