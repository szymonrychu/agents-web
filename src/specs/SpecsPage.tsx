import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { useSearchParams } from 'react-router'
import { SpecStatusChip } from './SpecStatusChip'
import { LabelChips } from '../labels/LabelChips'
import { LabelEditor } from '../labels/LabelEditor'
import { useProject } from '../projects/ProjectContext'
import { FormError, usePoll } from '../triggers'
import { listSpecs, type SpecSummary, type SpecPage, type SpecStatus } from './api'
import { specPath } from './paths'
import { ProjectLink } from '../backends/ProjectLink'
import { useSpecStream } from './useSpecStream'
import { PageHeader } from '../layout/PageHeader'
import { ResponsiveTable, type Column } from '../layout/ResponsiveTable'

const COLUMNS = (addLabel: (label: string) => void): Column<SpecSummary>[] => [
  { key: 'key', label: 'Key', role: 'primary', render: (s) => <ProjectLink to={specPath(s.key)}>{s.key}</ProjectLink> },
  { key: 'name', label: 'Name', role: 'meta', render: (s) => s.name || '-' },
  { key: 'title', label: 'Title', role: 'secondary', render: (s) => s.title },
  { key: 'status', label: 'Status', role: 'meta', render: (s) => <SpecStatusChip status={s.status} previousStatus={s.previous_status} openQuestions={s.open_questions} pendingApprovals={s.pending_approvals} /> },
  { key: 'project', label: 'Project', role: 'meta', render: (s) => <Chip size="small" variant="outlined" label={s.project} /> },
  { key: 'labels', label: 'Labels', role: 'meta', render: (s) => (s.labels.length > 0 ? <LabelChips labels={s.labels} onClick={addLabel} /> : '-') },
]

const POLL_MS = 10000
type Filter = SpecStatus | 'all'
const STATUSES: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'review', label: 'Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'archived', label: 'Archived' },
]

function asStatus(raw: string | null): Filter {
  return STATUSES.some((s) => s.value === raw) ? (raw as Filter) : 'all'
}

export function SpecsPage() {
  const [params, setParams] = useSearchParams()
  const status = asStatus(params.get('status'))
  const name = params.get('name') ?? ''
  const labels = params.getAll('label')
  const { project } = useProject()
  const query = { status: status === 'all' ? undefined : status, name: name || undefined, project, labels }

  const { data, error, loading, refresh } = usePoll(() => listSpecs(query), POLL_MS, [status, name, project, labels.join('\n')])
  useSpecStream(() => void refresh())

  // Further pages are appended to the first one; a poll or a filter change starts over.
  const [extra, setExtra] = useState<{ page: SpecPage | undefined; items: SpecSummary[]; next: string | null } | null>(null)
  const more = extra !== null && extra.page === data ? extra : null
  const items = [...(data?.items ?? []), ...(more?.items ?? [])]
  const next = more ? more.next : (data?.next_cursor ?? null)
  const loadMore = async () => {
    if (next === null) return
    const page = await listSpecs({ ...query, cursor: next })
    setExtra({ page: data, items: [...(more?.items ?? []), ...page.items], next: page.next_cursor })
  }

  const update = (edit: (p: URLSearchParams) => void) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev)
      edit(p)
      return p
    }, { replace: true })
  const setLabels = (next: string[]) =>
    update((p) => {
      p.delete('label')
      for (const l of next) p.append('label', l)
    })
  const addLabel = (label: string) => {
    if (!labels.includes(label)) setLabels([...labels, label])
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 0, overflow: 'auto', p: 2 }}>
      <PageHeader title="Specs" backTo="/" />
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <ToggleButtonGroup
          exclusive
          size="small"
          aria-label="Status"
          sx={{ flexWrap: 'wrap', maxWidth: '100%' }}
          value={status}
          onChange={(_, v: Filter | null) => v !== null && update((p) => (v === 'all' ? p.delete('status') : p.set('status', v)))}
        >
          {STATUSES.map((s) => (
            <ToggleButton key={s.value} value={s.value}>{s.label}</ToggleButton>
          ))}
        </ToggleButtonGroup>
        <TextField size="small" label="Name" value={name} onChange={(e) => update((p) => (e.target.value === '' ? p.delete('name') : p.set('name', e.target.value)))} />
        <Box sx={{ minWidth: 240, flexGrow: 1 }}>
          <LabelEditor value={labels} onChange={setLabels} />
        </Box>
      </Box>
      <FormError error={error} />
      <ResponsiveTable rows={items} columns={COLUMNS(addLabel)} rowKey={(s) => s.key} ariaLabel="Specs" cardLabel={(s) => `Spec ${s.key}`} />
      {!loading && items.length === 0 && !error && <Typography color="text.secondary">No specs</Typography>}
      {next !== null && <Box><Button onClick={() => void loadMore()}>Load more</Button></Box>}
    </Box>
  )
}
