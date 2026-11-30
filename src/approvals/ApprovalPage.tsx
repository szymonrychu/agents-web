import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import { Link as RouterLink } from 'react-router'
import { NotFound } from '../layout/NotFound'
import { PageHeader } from '../layout/PageHeader'
import { taskPath } from '../tasks/paths'
import { FormError } from '../triggers'
import { ApprovalCard } from './ApprovalCard'
import { listApprovals, type Approval } from './api'

/** One approval at `/approvals/<id>`, found in the approvals list (every status, so an answered one still opens). */
export function ApprovalPage({ id }: { id: number }) {
  const [items, setItems] = useState<Approval[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let cancelled = false
    listApprovals({ status: 'all' }).then(
      (r) => {
        if (cancelled) return
        setItems(r.items)
        setError(null)
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)))
      },
    )
    return () => {
      cancelled = true
    }
  }, [reload])

  const approval = items?.find((a) => a.id === id)
  if (items !== null && !approval) return <NotFound />
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, overflow: 'auto' }}>
      <PageHeader title={`D-${id}`} backTo="/approvals" />
      <FormError error={error} />
      {approval && (
        <>
          <Link component={RouterLink} to={taskPath(approval.task_key)}>{approval.task_title}</Link>
          <ApprovalCard taskKey={approval.task_key} decision={approval} onChanged={() => setReload((n) => n + 1)} />
        </>
      )}
    </Box>
  )
}
