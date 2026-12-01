import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router'
import { useProjectPath } from '../backends/paths'
import { NotFound } from '../layout/NotFound'
import { PageHeader } from '../layout/PageHeader'
import { taskPath } from '../tasks/paths'
import { FormError } from '../triggers'
import { ApprovalCard } from './ApprovalCard'
import { listApprovals, type Approval } from './api'

type Lookup = { approval: Approval | undefined; complete: boolean }

/** The taskboard's largest `GET /approvals` page; it has no cursor and no lookup by id. */
const APPROVALS_MAX_LIMIT = 200
/** `closed` is everything not open: answered, withdrawn, expired and lapsed-open (status open, expires_at past). */
const STATUSES = ['open', 'closed'] as const

/**
 * The approval `id`, looked up in the largest page of each status (two pages instead of one mixed page of 100).
 * `complete` is false when some page was full, so a miss may be an approval beyond what the taskboard lists, not a missing one.
 */
async function findApproval(id: number): Promise<Lookup> {
  const pages = await Promise.all(STATUSES.map((status) => listApprovals({ status, limit: APPROVALS_MAX_LIMIT })))
  return {
    approval: pages.flatMap((p) => p.items).find((a) => a.id === id),
    complete: pages.every((p) => p.items.length < APPROVALS_MAX_LIMIT),
  }
}

/** One approval at `/approvals/<id>`, looked up across every status (so an answered one still opens). */
export function ApprovalPage({ id }: { id: number }) {
  const [found, setFound] = useState<Lookup | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [reload, setReload] = useState(0)
  const withProject = useProjectPath()
  useEffect(() => {
    let cancelled = false
    findApproval(id).then(
      (r) => {
        if (cancelled) return
        setFound(r)
        setError(null)
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)))
      },
    )
    return () => {
      cancelled = true
    }
  }, [id, reload])

  const approval = found?.approval
  if (found?.complete && !approval) return <NotFound />
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, overflow: 'auto' }}>
      <PageHeader title={`D-${id}`} backTo="/approvals" />
      <FormError error={error} />
      {found && !approval && <Typography color="text.secondary">{`D-${id} is not among the approvals the taskboard lists.`}</Typography>}
      {approval && (
        <>
          <Link component={RouterLink} to={withProject(taskPath(approval.task_key))}>{approval.task_title}</Link>
          <ApprovalCard taskKey={approval.task_key} decision={approval} onChanged={() => setReload((n) => n + 1)} />
        </>
      )}
    </Box>
  )
}
