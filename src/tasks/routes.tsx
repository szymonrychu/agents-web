import Box from '@mui/material/Box'
import { NotFound } from '../layout/NotFound'
import { Route, Routes, useParams } from 'react-router'
import { TaskDetail } from './TaskDetail'
import { TasksPage } from './TasksPage'
import { taskPath } from './paths'

export { taskPath }

function TaskRoute() {
  const { key = '' } = useParams()
  return (
    <Box data-testid="task-route" data-key={key} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <TaskDetail taskKey={key} />
    </Box>
  )
}

/** Mounted at `/tasks/*`: the list at the index, one task at `:key`, anything deeper is not found. */
export function TasksRoute() {
  return (
    <Routes>
      <Route index element={<Box data-testid="tasks-list-route" sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}><TasksPage /></Box>} />
      <Route path=":key" element={<TaskRoute />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
