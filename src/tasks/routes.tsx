import { NotFound } from '../layout/NotFound'
import { RouteBox } from '../layout/RouteBox'
import { Route, Routes, useParams } from 'react-router'
import { TaskDetail } from './TaskDetail'
import { TasksPage } from './TasksPage'
import { taskPath } from './paths'

export { taskPath }

function TaskRoute() {
  const { key = '' } = useParams()
  return (
    <RouteBox data-testid="task-route" data-key={key}>
      <TaskDetail taskKey={key} />
    </RouteBox>
  )
}

/** Mounted at `/tasks/*`: the list at the index, one task at `:key`, anything deeper is not found. */
export function TasksRoute() {
  return (
    <Routes>
      <Route index element={<RouteBox data-testid="tasks-list-route"><TasksPage /></RouteBox>} />
      <Route path=":key" element={<TaskRoute />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
