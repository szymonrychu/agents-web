import Box from '@mui/material/Box'
import { Route, Routes, useParams } from 'react-router'
import { NotFound } from '../layout/NotFound'
import { ApprovalPage } from './ApprovalPage'
import { ApprovalsPage } from './ApprovalsPage'

function ApprovalRoute() {
  const { id = '' } = useParams()
  return /^\d+$/.test(id) ? <ApprovalPage key={id} id={Number(id)} /> : <NotFound />
}

/** Mounted at `/approvals/*`: the open approvals at the index, one approval at `:id`, anything deeper is not found. */
export function ApprovalsRoute() {
  return (
    <Routes>
      <Route index element={<Box data-testid="approvals-route" sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}><ApprovalsPage /></Box>} />
      <Route path=":id" element={<ApprovalRoute />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
