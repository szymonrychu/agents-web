/** The session's spec progress as a session tab: spec, its tasks, plan steps with the current one, done over total. */
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'
import { ProjectLink } from '../backends/ProjectLink'
import { specPath } from '../specs/paths'
import { taskPath } from '../tasks/paths'
import { currentStep, doneTotal, type SpecProgress } from './specProgress'
import type { SpecProgressState } from './useSpecProgress'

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

/**
 * The progress panel of one session: its spec, tasks and plan steps. Without data (not loaded yet, or the spec went away) it is greyed.
 * @param state - the session's polled progress from `useSpecProgress`.
 */
export function SpecProgressPanel({ state: { progress, error } }: { state: SpecProgressState }) {
  const unavailable = error ? `Progress unavailable: ${error.message}` : undefined
  if (progress) {
    return (
      <>
        {unavailable && <Typography variant="caption" color="text.secondary" sx={{ px: 2 }}>{unavailable}</Typography>}
        <ProgressDetails progress={progress} />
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
