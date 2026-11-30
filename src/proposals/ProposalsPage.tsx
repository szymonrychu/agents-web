/** Settings > Proposals: active and closed change proposals; a row opens the review dialog (read-only when terminal). */
import Box from '@mui/material/Box'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import Typography from '@mui/material/Typography'
import { useEffect, useState, type JSX } from 'react'
import { formatAge, useNow } from '../chat/agentAge'
import { FormError, usePoll } from '../triggers'
import { getProposal, listProposals, type ProposalView } from './api'
import { ProposalReviewDialog } from './ProposalReviewDialog'
import { ItemNotFound, useItemRoute } from '../backends/useItemRoute'
import { PageHeader } from '../layout/PageHeader'
import { ResponsiveTable, type Column } from '../layout/ResponsiveTable'

const POLL_MS = 20000

type TabId = 'active' | 'closed'

export interface ProposalsPageProps {
  onBack: () => void
}

export function ProposalsPage({ onBack }: ProposalsPageProps): JSX.Element {
  const now = useNow()
  const [tab, setTab] = useState<TabId>('active')
  const { itemId, open, close } = useItemRoute('proposals')
  const [fetched, setFetched] = useState<{ id: string; proposal?: ProposalView }>()
  const { data, error, loading, refresh } = usePoll(() => listProposals(tab), POLL_MS, [tab])
  const rows = data ?? []
  // The open proposal is fetched by its URL id, so a closed one or one outside the tab opens too.
  useEffect(() => {
    if (!itemId) return
    let live = true
    getProposal(Number(itemId)).then((proposal) => live && setFetched({ id: itemId, proposal }), () => live && setFetched({ id: itemId }))
    return () => {
      live = false
    }
  }, [itemId])
  const current = fetched?.id === itemId ? fetched : undefined
  const opened = current?.proposal ?? null
  const missing = current !== undefined && !current.proposal
  const columns: Column<ProposalView>[] = [
    { key: 'kind', label: 'Kind', role: 'meta', render: (p) => p.kind },
    { key: 'target', label: 'Target', role: 'primary', render: (p) => p.target_name },
    { key: 'proposer', label: 'Proposer', role: 'meta', render: (p) => p.proposer_slug },
    { key: 'status', label: 'Status', role: 'meta', render: (p) => p.status },
    { key: 'revision', label: 'Revision', role: 'meta', render: (p) => `r${p.revision}` },
    { key: 'age', label: 'Age', role: 'meta', render: (p) => formatAge(now - Date.parse(p.created_at)) },
  ]
  if (itemId && missing) return <ItemNotFound onClose={close} />
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 0, overflow: 'auto' }}>
      <PageHeader title="Proposals" onBack={onBack} />
      <Tabs value={tab} onChange={(_e, v: TabId) => setTab(v)}>
        <Tab value="active" label="Active" />
        <Tab value="closed" label="Closed" />
      </Tabs>
      {error && <FormError error={error} />}
      {!loading && !error && rows.length === 0 && <Typography color="text.secondary">{`No ${tab} proposals`}</Typography>}
      {rows.length > 0 && (
        <ResponsiveTable
          rows={rows}
          columns={columns}
          rowKey={(p) => String(p.id)}
          ariaLabel="Proposals"
          cardLabel={(p) => `Proposal ${p.target_name}`}
          onRowClick={(p) => open(String(p.id))}
        />
      )}
      {opened && (
        <ProposalReviewDialog
          key={`${opened.id}:${opened.revision}`}
          proposal={opened}
          onClose={() => {
            close()
            void refresh()
          }}
          onChanged={() => void refresh()}
        />
      )}
    </Box>
  )
}
