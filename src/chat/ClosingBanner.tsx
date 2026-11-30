/** "Closing when idle" banner for a pending self-close ("Closing for inactivity when idle, not before HH:MMZ" for an inactivity close, "Lifetime reached: closing when idle, not before HH:MMZ" for an autoclose), with a Keep session button that cancels it; the status stream hides it afterwards. A weekly hard usage close shows the stop text (with its deadline) as a warning and no button, as it cannot be kept. */
import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { ApiError, cancelSessionClose, type SessionView } from '../api/client'
import { usageCloseText, utcClock } from '../ribbon/sessionStatus'
import { formatAge, useNow } from './agentAge'

const TOO_LATE = 'Too late: the session is already being discarded'

function leadText(session: SessionView, deadline: string | null, age: string): string {
  if (session.close_kind === 'usage') return usageCloseText(session.close_deadline_at)
  if (session.close_kind === 'inactivity') return deadline === null ? `Closing for inactivity${age}` : `Closing for inactivity when idle, not before ${deadline}`
  if (session.close_kind === 'autoclose') return deadline === null ? `Lifetime reached: closing when idle${age}` : `Lifetime reached: closing when idle, not before ${deadline}`
  return `Closing when idle${age}`
}

export function ClosingBanner({ session }: { session: SessionView }) {
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ sessionId: string; text: string } | null>(null)
  if (session.desired !== 'active' || !session.close_requested_at) return null
  const keep = async () => {
    setBusy(true)
    setError(null)
    try {
      await cancelSessionClose(session.id)
    } catch (e) {
      const text = e instanceof ApiError && e.code === 'session_deleting' ? TOO_LATE : e instanceof ApiError && e.code === 'usage_hard_limit' ? usageCloseText(null) : e instanceof Error ? e.message : String(e)
      setError({ sessionId: session.id, text })
    } finally {
      setBusy(false)
    }
  }
  const requestedAt = Date.parse(session.close_requested_at)
  const deadline = utcClock(session.close_deadline_at)
  const age = Number.isFinite(requestedAt) ? `, requested ${formatAge(now - requestedAt)} ago` : ''
  const reason = session.close_reason ? `: ${session.close_reason}` : ''
  const usage = session.close_kind === 'usage'
  const lead = leadText(session, deadline, age)
  const shownError = !usage && error && error.sessionId === session.id ? error.text : null
  return (
    <Alert
      severity={usage ? 'warning' : 'info'}
      variant="outlined"
      sx={{ my: 1 }}
      action={
        usage ? undefined : (
          <Button color="inherit" size="small" disabled={busy} onClick={keep}>
            Keep session
          </Button>
        )
      }
    >
      {usage ? lead : `${lead}${reason}`}
      {shownError ? (
        <Typography component="div" variant="caption" sx={{ color: 'error.main' }}>
          {shownError}
        </Typography>
      ) : null}
    </Alert>
  )
}
