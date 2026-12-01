import Chip from '@mui/material/Chip'
import type { SpecStatus } from './api'

interface Props {
  status: SpecStatus
  previousStatus?: string | null
  openQuestions?: number
  pendingApprovals?: number
}

/** Status chip; a blocked spec also shows its status under the block and the open question / approval counts. */
export function SpecStatusChip({ status, previousStatus, openQuestions = 0, pendingApprovals = 0 }: Props) {
  if (status !== 'blocked') return <Chip size="small" label={status} />
  const parts = [`${openQuestions} open ${openQuestions === 1 ? 'question' : 'questions'}`, `${pendingApprovals} pending ${pendingApprovals === 1 ? 'approval' : 'approvals'}`]
  const under = previousStatus ? `was ${previousStatus}: ` : ''
  return <Chip size="small" color="warning" label={`blocked (${under}${parts.join(', ')})`} />
}
