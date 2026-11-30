import { useNavigate, useParams } from 'react-router'
import Button from '@mui/material/Button'
import { encodePath } from '../common/encodePath'
import { NotFound } from '../layout/NotFound'
import { settingsPath, useProjectPath } from './paths'

export interface ItemRoute {
  /** The open item's id from the URL (`/settings/<section>/<id>`), undefined on the list. */
  itemId: string | undefined
  /** Pushes the item's path; `?project=` carries over. */
  open: (id: string) => void
  /** Replaces the item's entry with the list path, so Back goes to the page before the item, never back into it. */
  close: () => void
}

/** The open item of a settings section lives in the URL: opening pushes, closing undoes the open by replacing it (T-868). */
export function useItemRoute(section: string): ItemRoute {
  const itemId = useParams()['*'] || undefined
  const navigate = useNavigate()
  const withProject = useProjectPath()
  return {
    itemId,
    open: (id) => navigate(withProject(`${settingsPath(section)}/${encodePath(id)}`)),
    close: () => navigate(withProject(settingsPath(section)), { replace: true }),
  }
}

/** What a section shows for an item id it does not have: not found, with a way back to the list. */
export function ItemNotFound({ onClose }: { onClose: () => void }) {
  return (
    <>
      <NotFound />
      <Button onClick={onClose} sx={{ alignSelf: 'flex-start' }}>Back to list</Button>
    </>
  )
}
