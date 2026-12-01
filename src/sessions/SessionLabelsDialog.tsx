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
  // null = idle; otherwise the latest list the user wants saved. Shown in place of the live labels.
  const [desired, setDesired] = useState<string[] | null>(null)
  const wanted = useRef<string[] | null>(null)
  const busy = useRef(false)
  const closing = useRef(false)
  const labels = desired ?? session.labels ?? []
  function settle(next: string[] | null) {
    wanted.current = next
    setDesired(next)
  }
  // one PATCH at a time; after each success send the latest wanted list if it changed meanwhile
  async function flush() {
    busy.current = true
    try {
      while (wanted.current) {
        const sent = wanted.current
        onUpdated(await setSessionLabels(session.id, sent))
        if (wanted.current === sent) settle(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      settle(null)
    } finally {
      busy.current = false
      if (closing.current) onClose()
    }
  }
  // a close while a save is in flight waits for the queue to drain, so no second dialog races it
  function requestClose() {
    if (busy.current) closing.current = true
    else onClose()
  }
  function edit(next: string[]) {
    setError(null)
    settle(next)
    if (!busy.current) void flush()
  }
  return (
    <Dialog open onClose={requestClose} fullWidth maxWidth="sm">
      <DialogTitle>Labels - {session.slug}</DialogTitle>
      <DialogContent sx={{ pt: 1 }}>
        <LabelEditor label="Session labels" value={labels} onChange={edit} />
        {error && <FormHelperText error>{error}</FormHelperText>}
      </DialogContent>
      <DialogActions>
        <Button onClick={requestClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
