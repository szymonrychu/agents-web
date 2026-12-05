/** The Canvas tab: the project's HTML artifacts in a sandboxed frame, a version list, exports and a prompt box. */
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useCallback, useEffect, useRef, useState } from 'react'
import { eventStreamUrl, postMessage, type SessionView } from '../api/client'
import { openStream } from '../api/stream'
import { artifactUrl, listArtifacts, type ArtifactMeta } from './api'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function CanvasPanel({ session }: { session: SessionView }) {
  const { id, project } = session
  const [items, setItems] = useState<ArtifactMeta[]>([])
  const [error, setError] = useState<string>()
  // name is unset until the user picks (or an event names) an artifact; version is unset for "newest".
  const [sel, setSel] = useState<{ name?: string; version?: number }>({})
  const [text, setText] = useState('')
  const [sendError, setSendError] = useState<string>()
  const frame = useRef<HTMLIFrameElement>(null)

  const refresh = useCallback(() => {
    listArtifacts(project).then((a) => { setItems(a); setError(undefined) }, (e: unknown) => setError(message(e)))
  }, [project])
  useEffect(refresh, [refresh])
  useEffect(() => {
    const stream = openStream(eventStreamUrl(id), {
      eventNames: ['artifact'],
      onOpen: refresh,
      onEvent: (data) => {
        const { name, version } = data as { name: string; version: number }
        refresh()
        setSel((s) => (s.name === undefined || s.name === name ? { name, version } : s))
      },
    })
    return () => stream.close()
  }, [id, refresh])

  if (error) return <Alert severity="error">{`Could not load artifacts: ${error}`}</Alert>
  if (items.length === 0) return <Typography color="text.secondary">No artifacts yet: the agent publishes with the orchestrator_artifact tool.</Typography>

  const newest = items.reduce((a, b) => (b.created_at > a.created_at ? b : a))
  const names = [...new Set(items.map((i) => i.name))]
  // An event can name an artifact the refetch has not delivered yet: keep the newest until it lands.
  const name = sel.name !== undefined && names.includes(sel.name) ? sel.name : newest.name
  const versions = items.filter((i) => i.name === name).sort((a, b) => b.version - a.version)
  const current = versions.find((v) => v.version === sel.version) ?? versions[0]
  const url = artifactUrl(project, name, current.version)
  const post = (msg: string) => frame.current?.contentWindow?.postMessage(msg, '*')
  const send = () => {
    setSendError(undefined)
    postMessage(id, { text: `[canvas ${name} v${current.version}] ${text.trim()}`, lane: 'regular' })
      .then(() => setText(''), (e: unknown) => setSendError(message(e)))
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%', minHeight: 0 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
        <Select size="small" value={name} onChange={(e) => setSel({ name: e.target.value })} inputProps={{ 'aria-label': 'Artifact' }}>
          {names.map((n) => <MenuItem key={n} value={n}>{n}</MenuItem>)}
        </Select>
        <Select size="small" value={current.version} onChange={(e) => setSel({ name, version: Number(e.target.value) })} inputProps={{ 'aria-label': 'Version' }}>
          {versions.map((v) => (
            <MenuItem key={v.version} value={v.version}>{`v${v.version} - ${v.created_by} - ${new Date(v.created_at).toLocaleString()}`}</MenuItem>
          ))}
        </Select>
        <Button size="small" onClick={() => post('print')}>Export PDF</Button>
        <Button size="small" onClick={() => post('png')}>Export PNG</Button>
        <Button size="small" component="a" href={url} download={`${name}-v${current.version}.html`}>Download HTML</Button>
        <Button size="small" component="a" href={url} target="_blank" rel="noopener noreferrer">Open in new tab</Button>
      </Box>
      <Box
        component="iframe"
        ref={frame}
        title={`${name} v${current.version}`}
        sandbox="allow-scripts allow-modals allow-downloads"
        referrerPolicy="no-referrer"
        src={url}
        sx={{ flexGrow: 1, minHeight: 400, width: '100%', border: 0, bgcolor: 'common.white' }}
      />
      {sendError && <Alert severity="error">{sendError}</Alert>}
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField size="small" fullWidth placeholder="Ask for a change to this artifact" value={text} onChange={(e) => setText(e.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Instruction' } }} />
        <Button variant="contained" disabled={text.trim() === ''} onClick={send}>Send</Button>
      </Box>
    </Box>
  )
}
