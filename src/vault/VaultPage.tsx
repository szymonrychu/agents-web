/** Settings > Vault: entries of secret env values, create, edit, rotate, duplicate, delete and detail. */
import { useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { ItemNotFound, useItemRoute } from '../backends/useItemRoute'
import { PageHeader } from '../layout/PageHeader'
import { FormError } from '../triggers'
import { listEntries } from './api'
import type { EntryView } from './api'
import { DeleteDialog } from './DeleteDialog'
import { DetailPanel } from './DetailPanel'
import { EditDialog } from './EditDialog'
import { duplicateInit, EntryDialog } from './EntryDialog'
import type { EntryInit } from './EntryDialog'
import { RotateDialog } from './RotateDialog'

type Dialog =
  | { kind: 'create'; init?: EntryInit }
  | { kind: 'edit' | 'rotate' | 'delete'; entry: EntryView }

const matches = (e: EntryView, text: string, label: string) => {
  const t = text.toLowerCase()
  if (label !== '' && !e.labels.includes(label)) return false
  return t === '' || [e.name, e.description, ...e.labels, ...e.envs.map((v) => v.env)].some((s) => s.toLowerCase().includes(t))
}

/** An open detail id that the loaded list does not have. */
const detailMissing = (id: string | undefined, loaded: boolean, entries: EntryView[]) => id !== undefined && loaded && !entries.some((e) => e.id === id)

export function VaultPage({ onBack }: { onBack: () => void }) {
  const [entries, setEntries] = useState<EntryView[]>([])
  const [text, setText] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState<unknown>()
  const [loaded, setLoaded] = useState(false)
  const [dialog, setDialog] = useState<Dialog>()
  const { itemId: detailId, open: openDetail, close: closeDetail } = useItemRoute('vault')

  const [tick, setTick] = useState(0)
  const reload = () => setTick((t) => t + 1)
  useEffect(() => {
    let live = true
    listEntries()
      .then((list) => {
        if (!live) return
        setEntries(list)
        setError(undefined)
      })
      .catch((e: unknown) => {
        if (!live) return
        setEntries([])
        setError(e)
      })
      .finally(() => live && setLoaded(true))
    return () => {
      live = false
    }
  }, [tick])

  const allLabels = useMemo(() => [...new Set(entries.flatMap((e) => e.labels))].sort(), [entries])
  const shown = entries.filter((e) => matches(e, text, label))
  const done = () => {
    setDialog(undefined)
    reload()
  }

  return detailMissing(detailId, loaded && !error, entries) ? (
    <ItemNotFound onClose={closeDetail} />
  ) : (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 0, overflow: 'auto' }}>
      <PageHeader title="Vault" onBack={onBack}>
        <Button variant="contained" onClick={() => setDialog({ kind: 'create' })}>New entry</Button>
      </PageHeader>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        <TextField size="small" label="Filter" value={text} onChange={(e) => setText(e.target.value)} sx={{ flexGrow: 1, width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 240 } }} />
        <TextField
          size="small"
          select
          label="Label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
          sx={{ width: { xs: '100%', sm: 'auto' }, minWidth: { sm: 160 } }}
        >
          <option value="">All labels</option>
          {allLabels.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </TextField>
      </Box>
      <FormError error={error instanceof Error ? error : undefined} />
      {detailId && <DetailPanel key={detailId} entryId={detailId} refresh={tick} onClose={closeDetail} />}
      {loaded && !error && shown.length === 0 && <Typography color="text.secondary">No entries.</Typography>}
      {shown.map((e) => (
        <Paper key={e.id} variant="outlined" component="article" aria-label={`Entry ${e.name}`} sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Typography sx={{ fontWeight: 500 }}>{e.name}</Typography>
            {e.labels.map((l) => (
              <Chip key={l} size="small" label={l} onClick={() => setLabel(l)} />
            ))}
            <Box sx={{ flexGrow: 1 }} />
            <Typography variant="body2" color="text.secondary">attachments: {e.attachments_count ?? 'unknown'}</Typography>
          </Box>
          {e.description && <Typography variant="body2" color="text.secondary">{e.description}</Typography>}
          <Box component="ul" sx={{ m: 0, pl: 2 }}>
            {e.envs.map((v) => (
              <li key={v.env}>
                <code>{v.env}</code> = {v.protected ? <em>set, v{e.version}</em> : <code>{v.value}</code>}
              </li>
            ))}
          </Box>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button size="small" onClick={() => openDetail(e.id)}>Details</Button>
            <Button size="small" onClick={() => setDialog({ kind: 'edit', entry: e })}>Edit</Button>
            {e.envs.some((v) => v.protected) && <Button size="small" onClick={() => setDialog({ kind: 'rotate', entry: e })}>Rotate</Button>}
            <Button size="small" onClick={() => setDialog({ kind: 'create', init: duplicateInit(e) })}>Duplicate as new</Button>
            <Button size="small" color="error" onClick={() => setDialog({ kind: 'delete', entry: e })}>Delete</Button>
          </Box>
        </Paper>
      ))}
      <VaultDialogs dialog={dialog} onClose={() => setDialog(undefined)} onDone={done} onDeleted={(id) => id === detailId && closeDetail()} />
    </Box>
  )
}

function VaultDialogs({ dialog, onClose, onDone, onDeleted }: { dialog: Dialog | undefined; onClose: () => void; onDone: () => void; onDeleted: (id: string) => void }) {
  if (!dialog) return null
  switch (dialog.kind) {
    case 'create':
      return <EntryDialog init={dialog.init} onClose={onClose} onCreated={onDone} />
    case 'edit':
      return <EditDialog entry={dialog.entry} onClose={onClose} onSaved={onDone} />
    case 'rotate':
      return <RotateDialog entry={dialog.entry} onClose={onClose} onRotated={onDone} />
    case 'delete':
      return (
        <DeleteDialog
          entry={dialog.entry}
          onClose={onClose}
          onDeleted={() => {
            onDeleted(dialog.entry.id)
            onDone()
          }}
        />
      )
  }
}
