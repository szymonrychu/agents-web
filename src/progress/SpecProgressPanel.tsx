/** The session's spec progress beside the chat: spec, its tasks, plan steps with the current one, done over total. */
import ExpandLess from '@mui/icons-material/ExpandLess'
import ExpandMore from '@mui/icons-material/ExpandMore'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Collapse from '@mui/material/Collapse'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import { type ReactNode, useState } from 'react'
import { ProjectLink } from '../backends/ProjectLink'
import { useLayout } from '../layout/useLayout'
import { specPath } from '../specs/paths'
import { taskPath } from '../tasks/paths'
import { useSpecStream } from '../specs/useSpecStream'
import { useTaskStream } from '../tasks/useTaskStream'
import { usePoll } from '../triggers/usePoll'
import { currentStep, doneTotal, loadSpecProgress, type SpecProgress } from './specProgress'

/** Progress poll cadence; the task and spec streams refresh in between. */
const POLL_MS = 10_000

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function ListSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section" aria-label={title}>
      <Typography variant="overline" color="text.secondary">{title}</Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>{children}</Box>
    </Box>
  )
}

function ProgressItem({ to, label, status, current, extra }: { to: string; label: string; status: string; current?: boolean; extra?: string }) {
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <ProjectLink to={to} aria-current={current ? 'step' : undefined} sx={{ fontWeight: current ? 'bold' : undefined }}>
        {label}
      </ProjectLink>
      <Chip size="small" variant="outlined" label={status} />
      {extra && <Typography variant="caption" color="warning.main">{extra}</Typography>}
    </Box>
  )
}

function DoneBar({ progress }: { progress: SpecProgress }) {
  const { done, total } = doneTotal(progress)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <LinearProgress variant="determinate" value={total ? (100 * done) / total : 0} sx={{ flexGrow: 1 }} aria-label="Spec progress" />
      <Typography variant="caption">{`${done}/${total} done`}</Typography>
    </Box>
  )
}

function ProgressDetails({ progress }: { progress: SpecProgress }) {
  const { spec, tasks, steps } = progress
  const current = currentStep(steps)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, p: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <ProjectLink to={specPath(spec.key)} variant="subtitle2">{`${spec.key} ${spec.title}`}</ProjectLink>
        <Chip size="small" label={spec.status} />
      </Box>
      <DoneBar progress={progress} />
      {tasks.length > 0 && (
        <ListSection title="Tasks">
          {tasks.map((t) => (
            <ProgressItem key={t.key} to={taskPath(t.key)} label={`${t.key} ${t.title}`} status={t.status} extra={t.open_decisions ? plural(t.open_decisions, 'open decision') : undefined} />
          ))}
        </ListSection>
      )}
      {steps.length > 0 && (
        <ListSection title="Steps">
          {steps.map((s) => (
            <ProgressItem key={s.key} to={taskPath(s.key)} label={`${s.step}. ${s.title}`} status={s.status} current={s.key === current?.key} />
          ))}
        </ListSection>
      )}
    </Box>
  )
}

function PhoneStrip({ progress, stale }: { progress: SpecProgress; stale?: string }) {
  const [open, setOpen] = useState(false)
  const { done, total } = doneTotal(progress)
  return (
    <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
      <Button fullWidth aria-expanded={open} onClick={() => setOpen(!open)} endIcon={open ? <ExpandLess /> : <ExpandMore />} sx={{ justifyContent: 'space-between' }}>
        {`${progress.spec.key} ${done}/${total} done`}
      </Button>
      {stale && <Typography variant="caption" color="text.secondary" sx={{ px: 2 }}>{stale}</Typography>}
      <Collapse in={open} unmountOnExit>
        <ProgressDetails progress={progress} />
      </Collapse>
    </Box>
  )
}

/**
 * The progress panel of one session. The spec is the one of the session's most recently updated in_progress task; without one
 * the desktop panel is greyed (so the layout does not jump) and the phone strip is not rendered.
 * @param sessionId - the session whose tasks (assigned, created or asked by it) are looked up on the taskboard.
 */
export function SpecProgressPanel({ sessionId }: { sessionId: string }) {
  // Keyed by session so one session's spec never shows under another while the next one loads.
  return <SessionProgress key={sessionId} sessionId={sessionId} />
}

function SessionProgress({ sessionId }: { sessionId: string }) {
  const phone = useLayout() === 'phone'
  const { data, error, refresh } = usePoll(() => loadSpecProgress(sessionId), POLL_MS, [sessionId])
  useTaskStream(() => void refresh())
  useSpecStream(() => void refresh())
  const unavailable = error ? `Progress unavailable: ${error.message}` : undefined
  if (phone) return data ? <PhoneStrip progress={data} stale={unavailable} /> : null
  if (data) {
    return (
      <>
        {unavailable && <Typography variant="caption" color="text.secondary" sx={{ px: 2 }}>{unavailable}</Typography>}
        <ProgressDetails progress={data} />
      </>
    )
  }
  return (
    <Box role="group" aria-label="Spec progress" aria-disabled="true" sx={{ p: 2, opacity: 0.5 }}>
      <Typography color="text.secondary">No spec in progress</Typography>
      {unavailable && <Typography variant="caption" color="text.secondary">{unavailable}</Typography>}
    </Box>
  )
}
