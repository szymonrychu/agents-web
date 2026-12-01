import { useEffect, useState } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { ProjectField } from '../projects/ProjectField'
import { useProject } from '../projects/ProjectContext'
import { LabelEditor } from '../labels/LabelEditor'
import { FormError } from '../triggers'
import { listSpecs, type SpecSummary } from '../specs/api'
import { createTask, type Task } from './api'

export interface CreateTaskDialogProps {
  open: boolean
  onClose: () => void
  onCreated: (task: Task) => void
}

const MAX_SPEC_PAGES = 20

/** A user-created idea or task; the client key makes a retried submit idempotent. */
export function CreateTaskDialog({ open, onClose, onCreated }: CreateTaskDialogProps) {
  const { project: selected } = useProject()
  const [project, setProject] = useState(selected ?? 'default')
  const [kind, setKind] = useState<'idea' | 'task'>('task')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [labels, setLabels] = useState<string[]>([])
  const [error, setError] = useState<Error | null>(null)
  const [spec, setSpec] = useState('')
  const [specs, setSpecs] = useState<SpecSummary[]>([])
  const [specsError, setSpecsError] = useState<Error | null>(null)
  const [specsLoading, setSpecsLoading] = useState(false)
  const [clientKey] = useState(() => crypto.randomUUID())

  useEffect(() => {
    if (!open) return
    let live = true
    void (async () => {
      setSpecsLoading(true)
      setSpecsError(null)
      try {
        const all: SpecSummary[] = []
        let cursor: string | undefined
        for (let i = 0; i < MAX_SPEC_PAGES; i++) {
          const page = await listSpecs({ project, limit: 200, ...(cursor ? { cursor } : {}) })
          all.push(...page.items)
          if (!page.next_cursor) break
          cursor = page.next_cursor
        }
        if (!live) return
        const active = all.filter((s) => s.status !== 'archived')
        setSpecs(active)
        setSpec((cur) => (active.some((s) => s.key === cur) ? cur : ''))
      } catch (e) {
        if (live) { setSpecs([]); setSpec(''); setSpecsError(e instanceof Error ? e : new Error(String(e))) }
      } finally {
        if (live) setSpecsLoading(false)
      }
    })()
    return () => { live = false }
  }, [project, open])

  const needsSpec = kind === 'task'
  const create = async () => {
    setError(null)
    try {
      onCreated(await createTask({ title: title.trim(), body, kind, labels, project, ...(needsSpec ? { spec } : {}), client_key: clientKey }))
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>New task</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
        <FormError error={specsError} />
        <FormError error={error} />
        <ToggleButtonGroup exclusive size="small" aria-label="Kind" value={kind} onChange={(_, v: 'idea' | 'task' | null) => v !== null && setKind(v)}>
          <ToggleButton value="task">Task</ToggleButton>
          <ToggleButton value="idea">Idea</ToggleButton>
        </ToggleButtonGroup>
        <TextField size="small" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
        <TextField size="small" label="Description" multiline minRows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        <ProjectField value={project} onChange={(p) => { setProject(p); setSpec('') }} />
        {needsSpec ? (
          <TextField select required size="small" label="Spec" value={spec} onChange={(e) => setSpec(e.target.value)} helperText={specsLoading ? 'Loading specs' : specs.length === 0 && !specsError ? 'no specs in this project: create one first' : 'A task belongs to a spec of the project'} fullWidth>
            {specs.map((s) => <MenuItem key={s.key} value={s.key}>{`${s.key} ${s.title}`}</MenuItem>)}
          </TextField>
        ) : null}
        <LabelEditor value={labels} onChange={setLabels} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={title.trim() === '' || (needsSpec && spec === '')} onClick={() => void create()}>Create</Button>
      </DialogActions>
    </Dialog>
  )
}
