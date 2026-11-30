import { NotFound } from '../layout/NotFound'
import { RouteBox } from '../layout/RouteBox'
import { Route, Routes, useParams } from 'react-router'
import { DocumentPage } from './DocumentPage'
import { SpecPage } from './SpecPage'
import { SpecsPage } from './SpecsPage'
import { docPath, specPath } from './paths'

export { docPath, specPath }

function SpecRoute() {
  const { key = '' } = useParams()
  return (
    <RouteBox data-testid="spec-route" data-key={key}>
      <SpecPage key={key} specKey={key} />
    </RouteBox>
  )
}

function DocRoute() {
  const { key = '', '*': path = '' } = useParams()
  return (
    <RouteBox data-testid="doc-route" data-key={key} data-path={path}>
      <DocumentPage key={`${key}/${path}`} specKey={key} path={path} />
    </RouteBox>
  )
}

/** Mounted at `/specs/*`: the list at the index, one spec at `:key`, one document at `:key/doc/<path>`, anything deeper is not found. */
export function SpecsRoute() {
  return (
    <Routes>
      <Route index element={<RouteBox data-testid="specs-list-route"><SpecsPage /></RouteBox>} />
      <Route path=":key" element={<SpecRoute />} />
      <Route path=":key/doc/*" element={<DocRoute />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
