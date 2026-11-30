import { Route, Routes } from 'react-router'
import { NotFound } from '../layout/NotFound'
import { RouteBox } from '../layout/RouteBox'
import { MindmapsPage } from './MindmapsPage'
import { mapPath } from './paths'

export { mapPath }

function Page() {
  return (
    <RouteBox data-testid="mindmaps-route">
      <MindmapsPage />
    </RouteBox>
  )
}

/** Mounted at `/mindmaps/*`: the index and one map at `:mapKey`; the selection travels in `?node=N-n&direction=D-n`. */
export function MindmapsRoute() {
  return (
    <Routes>
      <Route index element={<Page />} />
      <Route path=":mapKey" element={<Page />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default MindmapsRoute
