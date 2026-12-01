/** Session labels editor: the chips are the editor, every change is saved with PATCH /sessions/{id}/labels. */
import { useRef, useState } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormHelperText from '@mui/material/FormHelperText'
import { setSessionLabels } from '../api/client'
import type { SessionView } from '../api/client'
import { LabelEditor } from '../labels/LabelEditor'

export interface SessionLabelsDialogProps {
  /** The live session, so consecutive edits build on the labels already saved. */
  session: SessionView
  /** The session returned by the save, applied before the stream catches up. */
  onUpdated: (session: SessionView) => void
  onClose: () => void
}

export function SessionLabelsDialog({ session, onUpdated, onClose }: SessionLabelsDialogProps) {
  const [error, setError] = useState<string | null>(null)
  // the editor value: saves build on it, so edits made while a save is in flight are not lost
  const [labels, setLabels] = useState(session.labels ?? [])
  const latest = useRef(0)
  async function save(next: string[]) {
    const request = ++latest.current
    setLabels(next)
    setError(null)
    try {
      const saved = await setSessionLabels(session.id, next)
      if (request === latest.current) onUpdated(saved)
    } catch (e) {
      if (request !== latest.current) return
      setLabels(session.labels ?? [])
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Labels - {session.slug}</DialogTitle>
      <DialogContent sx={{ pt: 1 }}>
        <LabelEditor label="Session labels" value={labels} onChange={(labels) => void save(labels)} />
        {error && <FormHelperText error>{error}</FormHelperText>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
