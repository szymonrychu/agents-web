import { useCallback, useEffect, useState } from 'react'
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
  const load = useCallback(async () => {
    try {
      setItems((await listApprovals({ status: 'all' })).items)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    }
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the approvals on mount
    void load()
  }, [load])

  const approval = items?.find((a) => a.id === id)
  if (items !== null && !approval) return <NotFound />
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, overflow: 'auto' }}>
      <PageHeader title={`D-${id}`} backTo="/approvals" />
      <FormError error={error} />
      {approval && (
        <>
          <Link component={RouterLink} to={taskPath(approval.task_key)}>{approval.task_title}</Link>
          <ApprovalCard taskKey={approval.task_key} decision={approval} onChanged={() => void load()} />
        </>
      )}
    </Box>
  )
}
