import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Link from '@mui/material/Link'
import { useCallback, useEffect, useState } from 'react'
import { getChannel } from './api'

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; url: string }

/** Only an https URL goes into the iframe and the link; anything else from the connector is refused. */
const safeUrl = (raw: string): string | null => {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

/** The Open WebUI channel of one session: the URL comes from the connector, shown in an iframe with an open-in-new-tab link. */
export function OpenWebuiPanel({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  useEffect(() => {
    let live = true
    getChannel(sessionId).then(
      (c) => {
        if (!live) return
        const url = safeUrl(c.url)
        setState(url ? { status: 'ready', url } : { status: 'error', message: 'The connector returned an unusable channel URL' })
      },
      (e: unknown) => {
        if (live) setState({ status: 'error', message: e instanceof Error ? e.message : 'Request failed' })
      },
    )
    return () => {
      live = false
    }
  }, [sessionId, attempt])

  if (state.status === 'loading') {
    return (
      <Box role="status" aria-label="Loading Open WebUI" sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress />
      </Box>
    )
  }
  if (state.status === 'error') {
    return (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={retry}>Retry</Button>}>
        {`Open WebUI is unavailable: ${state.message}`}
      </Alert>
    )
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <Box sx={{ px: 1, py: 0.5, textAlign: 'right' }}>
        <Link href={state.url} target="_blank" rel="noopener noreferrer">Open in new tab</Link>
      </Box>
      <Box component="iframe" title="Open WebUI" src={state.url}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
        referrerPolicy="no-referrer"
        allow="clipboard-write"
        sx={{ flexGrow: 1, minHeight: 0, border: 0, width: '100%' }} />
    </Box>
  )
}
