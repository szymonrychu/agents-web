/** Chats: the connector's bot status and every discovered room, refreshed live. */
import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import Typography from '@mui/material/Typography'
import { ItemNotFound, useItemRoute } from '../backends/useItemRoute'
import { presetInProject } from '../projects/scope'
import { useProject } from '../projects/ProjectContext'
import { PageHeader } from '../layout/PageHeader'
import { FormError, usePoll, usePresetIndex } from '../triggers'
import { getMeta, listRooms } from './api'
import { ALL, RoomsTable } from './RoomsTable'
import { RoomDrawer } from './RoomDrawer'
import { DefaultPreset } from './DefaultPreset'
import { PreamblePanel } from './PreamblePanel'
import { RulesPanel } from './RulesPanel'
import { UsersTable } from './UsersTable'

type TabName = 'rooms' | 'users' | 'rules'

export interface ChatsPageProps {
  onBack: () => void
}

export function ChatsPage({ onBack }: ChatsPageProps) {
  const [kind, setKind] = useState(ALL)
  const [access, setAccess] = useState(ALL)
  const [tab, setTab] = useState<TabName>('rooms')
  const { itemId, open, close } = useItemRoute('chats')
  const [missingId, setMissingId] = useState<string | null>(null)
  const presets = usePresetIndex()
  const { project } = useProject()

  const { data: meta, error: metaError } = usePoll(getMeta, 5000, [])
  const { data: rooms, error, refresh } = usePoll(() => listRooms({ kind: kind || undefined, access: access || undefined }), 5000, [kind, access])

  if (itemId && itemId === missingId) return <ItemNotFound onClose={() => { setMissingId(null); close() }} />
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 0, overflow: 'auto' }}>
      <PageHeader title="Chats" onBack={onBack}>
        {meta && <Typography color="text.secondary" sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>{meta.user_id}</Typography>}
      </PageHeader>
      {meta && !meta.sync.healthy && (
        <Alert severity="warning">
          Matrix sync is unhealthy{meta.sync.last_sync_at ? `; last sync ${new Date(meta.sync.last_sync_at).toLocaleString()}` : ''}.
        </Alert>
      )}
      <FormError error={metaError} />
      <DefaultPreset meta={meta} />
      <PreamblePanel />
      <Tabs value={tab} onChange={(_, v: TabName) => setTab(v)} aria-label="Chats sections">
        <Tab value="rooms" label="Rooms" />
        <Tab value="users" label="Users" />
        <Tab value="rules" label="Rules" />
      </Tabs>
      {tab === 'rooms' && (
        <Box component="section" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <FormError error={error} />
          <RoomsTable
            rooms={(rooms ?? []).filter((r) => presetInProject(r.effective_preset_id ?? r.preset_id, presets, project))}
            kind={kind}
            access={access}
            presets={presets}
            onKind={setKind}
            onAccess={setAccess}
            onSelect={(r) => open(r.room_id)}
          />
          {rooms && rooms.length === 0 && <Typography color="text.secondary">No rooms discovered yet.</Typography>}
        </Box>
      )}
      {tab === 'users' && <UsersTable />}
      {tab === 'rules' && <RulesPanel meta={meta} />}
      <RoomDrawer roomId={itemId ?? null} onClose={close} onChanged={() => void refresh()} onMissing={setMissingId} />
    </Box>
  )
}
