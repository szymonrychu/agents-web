import { useCallback, useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { ProjectLink } from '../backends/ProjectLink'
import { FormError } from '../triggers'
import { taskPath } from '../tasks/paths'
import { approvalPath } from './paths'
import { chatAnswerBadge } from '../tasks/api'
import { listApprovals, RESULT_TEXT, type Approval } from './api'

const PAGE_SIZE = 20

const verdict = (a: Approval) =>
  a.status === 'answered' ? (a.answer?.label ?? RESULT_TEXT.answered) : a.status === 'withdrawn' ? RESULT_TEXT.withdrawn : RESULT_TEXT.expired

const line = (a: Approval) => {
  const via = chatAnswerBadge(a) ? ` ${chatAnswerBadge(a)}` : a.answered_via ? ` via ${a.answered_via}` : ''
  return `D-${a.id}: ${verdict(a)}${via} - ${new Date(a.answered_at ?? a.created_at).toLocaleString()}`
}

/** Closed approvals, newest first, paged with Load more; `reloadKey` change restarts from the first page. */
export function RecentApprovals({ reloadKey }: { reloadKey: number }) {
  const [items, setItems] = useState<Approval[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)

  const [loading, setLoading] = useState(false)
  const token = useRef(0)

  const load = useCallback(async (after: string | null) => {
    const mine = ++token.current
    if (!after) setCursor(null)
    setLoading(true)
    try {
      const r = await listApprovals({ status: 'closed', limit: PAGE_SIZE, ...(after ? { cursor: after } : {}) })
      if (mine !== token.current) return
      setItems((prev) => {
        if (!after) return r.items
        const seen = new Set(prev.map((a) => a.id))
        return [...prev, ...r.items.filter((a) => !seen.has(a.id))]
      })
      setCursor(r.next_cursor ?? null)
      setError(null)
    } catch (e) {
      if (mine !== token.current) return
      setError(e instanceof Error ? e : new Error(String(e)))
    } finally {
      if (mine === token.current) setLoading(false)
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
          <Button variant="outlined" disabled={loading} onClick={() => void load(cursor)}>Load more</Button>
        </Box>
      )}
    </Box>
  )
}
