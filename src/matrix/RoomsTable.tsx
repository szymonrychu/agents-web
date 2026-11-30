/** The discovered rooms: one row per room with kind, flags, access, routing and activity. */
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import { Link as RouterLink } from 'react-router'
import { ProjectCell } from '../triggers'
import type { PresetInfo } from '../triggers'
import type { RoomView } from './api'
import { ResponsiveTable, type Column } from '../layout/ResponsiveTable'
import { useProjectPath } from '../backends/paths'
import { sessionPath } from '../sessions/paths'

export const KINDS: Record<string, string> = { dm: 'DM', group: 'Group', matrix: 'Matrix', infrastructure: 'Infrastructure' }
export const ACCESS_STATES = ['allowed', 'denied', 'default']
export const ALL = ''

const UNITS: [number, string][] = [[86400, 'd'], [3600, 'h'], [60, 'm']]
function relative(iso: string): string {
  const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  for (const [size, unit] of UNITS) if (secs >= size) return `${Math.floor(secs / size)}${unit} ago`
  return `${secs}s ago`
}

export function AccessChip({ access }: { access: RoomView['access'] }) {
  const color = access.state === 'allowed' ? 'success' : access.state === 'denied' ? 'error' : 'default'
  const chip = <Chip size="small" label={access.state} color={color} aria-label={access.reason ? `${access.state}: ${access.reason}` : access.state} />
  return access.reason ? <Tooltip title={access.reason}>{chip}</Tooltip> : chip
}

export interface RoomsTableProps {
  rooms: RoomView[]
  kind: string
  access: string
  presets: Record<string, PresetInfo>
  onKind: (kind: string) => void
  onAccess: (access: string) => void
  onSelect: (room: RoomView) => void
}

const roomName = (r: RoomView) => r.name ?? r.alias ?? r.room_id

export function RoomsTable({ rooms, kind, access, presets, onKind, onAccess, onSelect }: RoomsTableProps) {
  const withProject = useProjectPath()
  const columns: Column<RoomView>[] = [
    { key: 'name', label: 'Name', role: 'primary', render: roomName },
    { key: 'kind', label: 'Kind', role: 'meta', render: (r) => (r.kind ? (KINDS[r.kind] ?? r.kind) : '-') },
    {
      key: 'flags', label: 'Flags', role: 'meta',
      render: (r) => (r.message_request || r.encrypted ? (
        <>
          {r.message_request && <Chip size="small" variant="outlined" label="Message request" sx={{ mr: 0.5 }} />}
          {r.encrypted && <Chip size="small" variant="outlined" label="Encrypted" />}
        </>
      ) : '-'),
    },
    { key: 'members', label: 'Members', role: 'none', render: (r) => r.member_count },
    { key: 'access', label: 'Access', role: 'meta', render: (r) => <AccessChip access={r.access} /> },
    { key: 'preset', label: 'Preset', role: 'none', render: (r) => (r.preset_id ? (presets[r.preset_id]?.name ?? r.preset_id) : '-') },
    { key: 'project', label: 'Project', role: 'none', sx: { whiteSpace: 'nowrap' }, render: (r) => <ProjectCell presetId={r.effective_preset_id ?? r.preset_id} index={presets} /> },
    { key: 'trigger', label: 'Trigger', role: 'none', render: (r) => r.effective_trigger },
    {
      key: 'session', label: 'Session', role: 'meta',
      render: (r) => (r.session?.id ? (
        <Link component={RouterLink} to={withProject(sessionPath(r.session.id))}>{r.session.slug ?? r.session.id}</Link>
      ) : (r.session?.slug || '-')),
    },
    {
      key: 'activity', label: 'Last activity', role: 'meta',
      render: (r) => (r.last_event_at ? <Tooltip title={new Date(r.last_event_at).toLocaleString()}><span>{relative(r.last_event_at)}</span></Tooltip> : '-'),
    },
    { key: 'queued', label: 'Queued', role: 'meta', render: (r) => r.queued },
  ]
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        <TextField select size="small" label="Kind" value={kind} onChange={(e) => onKind(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value={ALL}>all</MenuItem>
          {Object.entries(KINDS).map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Access" value={access} onChange={(e) => onAccess(e.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value={ALL}>all</MenuItem>
          {ACCESS_STATES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
      </Box>
      <ResponsiveTable
        rows={rooms}
        columns={columns}
        rowKey={(r) => r.room_id}
        ariaLabel="Rooms"
        cardLabel={(r) => `Room ${roomName(r)}`}
        onRowClick={onSelect}
      />
    </Box>
  )
}
