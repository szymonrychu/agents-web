import { useLocation, useNavigate, useParams } from 'react-router'
import { NotFound } from '../layout/NotFound'
import { RouteBox } from '../layout/RouteBox'
import { sessionPath } from '../sessions/paths'
import { settingsPath } from './paths'
import { useMenuEntries } from './registry'

/** Sections whose pages route an open item as `/settings/<section>/<id>`; any other section has no path below it. */
const ITEM_SECTIONS = new Set(['presets', 'vault', 'proposals', 'schedules', 'backups', 'webhooks', 'volumes', 'projects', 'chats', 'history'])

/** `/settings/<section>`: the page of that settings menu entry; not found for a section no configured backend registers. */
export function SettingsRoute() {
  const { section = '', '*': rest } = useParams()
  const navigate = useNavigate()
  const { key, search } = useLocation()
  const entry = useMenuEntries().find((e) => e.Page && e.path === settingsPath(section))
  if (!entry?.Page || (rest && !ITEM_SECTIONS.has(section))) return <NotFound />
  // Back walks history; a page opened fresh (no earlier entry) goes to the sessions list instead.
  const onBack = () => (key === 'default' ? navigate(sessionPath(null, search)) : navigate(-1))
  return (
    <RouteBox data-testid="settings-route" data-section={section}>
      <entry.Page onBack={onBack} />
    </RouteBox>
  )
}
