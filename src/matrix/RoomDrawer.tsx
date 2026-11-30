/** One room: members, preset and trigger settings, allow/deny rule actions and recent messages. */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Drawer from '@mui/material/Drawer'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { ApiError } from '../api/client'
import { ItemNotFound } from '../backends/useItemRoute'
import { OverridesEditor, usePresetSpec } from '../common/OverridesEditor'
import { overrideFieldErrors, overridesOf } from '../common/overrides'
import type { Overrides } from '../common/overrides'
import { ConfirmDialog } from '../layout/ConfirmDialog'
import { safeArea } from '../layout/safeArea'
import { FormError, PresetSelect } from '../triggers'
import { addRule, deleteRule, getRoom, listRules, setRoomSettings } from './api'
import type { RoomDetail, RuleView } from './api'
import { formatAliases, parseAliases } from './aliases'
import { RoomMessages } from './RoomMessages'
import { AccessChip } from './RoomsTable'
import { ResponsiveTable, type Column } from '../layout/ResponsiveTable'

type Pending = 'allow' | 'deny' | 'remove'

type Member = RoomDetail['members'][number]

const MEMBER_COLUMNS: Column<Member>[] = [
  { key: 'name', label: 'Name', role: 'primary', render: (m) => m.display_name || '-' },
  { key: 'matrix', label: 'Matrix id', role: 'meta', render: (m) => m.user_id },
  { key: 'facebook', label: 'Facebook id', role: 'meta', render: (m) => m.facebook_id || '-' },
  { key: 'access', label: 'Access', role: 'meta', render: (m) => <AccessChip access={m.access} /> },
]

export interface RoomDrawerProps {
  roomId: string | null
  onClose: () => void
  onChanged: () => void
  /** Called with the id when the room does not exist, so the page can show not found in place of its list. */
  onMissing?: (roomId: string) => void
}

export function RoomDrawer({ roomId, onClose, onChanged, onMissing }: RoomDrawerProps) {
  return (
    <Drawer anchor="right" open={roomId !== null} onClose={onClose} slotProps={{ paper: { role: 'dialog', 'aria-label': 'Room details', sx: { width: { xs: '100%', md: 640 }, p: 2, ...safeArea(['top', 'bottom', 'right'], 16) } } }}>
      {roomId && <RoomPanel key={roomId} roomId={roomId} onChanged={onChanged} onClose={onClose} onMissing={onMissing} />}
    </Drawer>
  )
}

function RoomPanel({ roomId, onChanged, onClose, onMissing }: { roomId: string; onChanged: () => void; onClose: () => void; onMissing?: (roomId: string) => void }) {
  const [room, setRoom] = useState<RoomDetail>()
  const [rule, setRule] = useState<RuleView>()
  const [rulesLoaded, setRulesLoaded] = useState(false)
  const [rulesError, setRulesError] = useState<Error>()
  const [preset, setPreset] = useState('')
  const [trigger, setTrigger] = useState('')
  const [mayInitiate, setMayInitiate] = useState(false)
  const [anonymize, setAnonymize] = useState(false)
  const [maySendFiles, setMaySendFiles] = useState(false)
  const [aliasesText, setAliasesText] = useState('')
  const [error, setError] = useState<Error>()
  const [missing, setMissing] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [reload, setReload] = useState(0)
  const [overrides, setOverrides] = useState<{ value: Overrides | null; valid: boolean }>({ value: null, valid: true })
  const [overrideErrors, setOverrideErrors] = useState<Record<string, string> | null>(null)
  const presetSpec = usePresetSpec(room?.effective_preset_id)

  useEffect(() => {
    let cancelled = false
    getRoom(roomId).then((r) => {
      if (cancelled) return
      setRoom(r)
      setOverrides({ value: overridesOf(r.overrides), valid: true })
      setPreset(r.preset_id ?? '')
      setTrigger(r.trigger ?? '')
      setMayInitiate(r.agents_may_initiate)
      setAnonymize(r.anonymize_names)
      setMaySendFiles(r.agents_may_send_files)
      setAliasesText(formatAliases(r.agent_aliases))
    }, (e: unknown) => {
      if (cancelled) return
      if (e instanceof ApiError && e.status === 404) {
        setMissing(true)
        onMissing?.(roomId)
      }
      else setError(e instanceof Error ? e : new Error(String(e)))
    })
    return () => { cancelled = true }
  }, [roomId, onMissing])

  useEffect(() => {
    let cancelled = false
    listRules().then((rules) => {
      if (cancelled) return
      setRule([...rules.allow, ...rules.deny].find((r) => r.kind === 'room' && r.value === roomId))
      setRulesLoaded(true)
      setRulesError(undefined)
    }, (e: unknown) => {
      if (cancelled) return
      setRulesLoaded(false)
      setRulesError(e instanceof Error ? e : new Error(String(e)))
    })
    return () => { cancelled = true }
  }, [roomId, reload])

  const fail = (e: unknown) => setError(e instanceof Error ? e : new Error(String(e)))

  const save = async () => {
    setError(undefined)
    setOverrideErrors(null)
    // omitted keeps the stored overrides; an empty object clears them
    const stored = overridesOf(room?.overrides)
    const changed = JSON.stringify(overrides.value) !== JSON.stringify(stored)
    try {
      const updated = await setRoomSettings(roomId, { ...(changed && { overrides: overrides.value ?? {} }), preset_id: preset || null, trigger: (trigger || null) as 'all' | 'mention' | null, agents_may_initiate: mayInitiate, anonymize_names: anonymize, agent_aliases: parseAliases(aliasesText), agents_may_send_files: maySendFiles })
      setRoom(updated)
      setAliasesText(formatAliases(updated.agent_aliases))
      setOverrides({ value: overridesOf(updated.overrides), valid: true })
      onChanged()
    } catch (e) {
      const refused = overrideFieldErrors(e)
      if (refused) setOverrideErrors(refused)
      else fail(e)
    }
  }

  const confirm = async () => {
    const action = pending
    setPending(null)
    if (!action) return
    setError(undefined)
    try {
      if (action === 'remove') {
        if (rule) await deleteRule(rule.id)
      } else {
        await addRule({ list: action, kind: 'room', value: roomId })
      }
      setReload((n) => n + 1)
      const fresh = await getRoom(roomId)
      setRoom(fresh)
      onChanged()
    } catch (e) {
      fail(e)
    }
  }

  const locked = room ? room.kind === 'infrastructure' || room.encrypted || !rulesLoaded : true
  const verb = pending === 'allow' ? 'Allow' : pending === 'deny' ? 'Deny' : 'Remove'

  if (missing) return <ItemNotFound onClose={onClose} />
  return (
    <>
      {room && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Typography component="h2" variant="h6">{room.name ?? room.alias ?? room.room_id}</Typography>
          <Typography variant="body2" color="text.secondary">{room.room_id}</Typography>
          <FormError error={error ?? rulesError} />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AccessChip access={room.access} />
            {rulesLoaded && rule ? (
              <Button color="warning" onClick={() => setPending('remove')}>Remove rule</Button>
            ) : (
              <>
                <Button disabled={locked} onClick={() => setPending('allow')}>Allow room</Button>
                <Button disabled={locked} color="error" onClick={() => setPending('deny')}>Deny room</Button>
              </>
            )}
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Typography component="h3" variant="subtitle1">Settings</Typography>
            <PresetSelect value={preset} onChange={setPreset} emptyLabel="Default preset" />
            <TextField select size="small" label="Trigger" value={trigger} onChange={(e) => setTrigger(e.target.value)} fullWidth>
              <MenuItem value="">Default</MenuItem>
              <MenuItem value="all">All messages</MenuItem>
              <MenuItem value="mention">Only when mentioned</MenuItem>
            </TextField>
            <TextField
              size="small"
              label="Agent aliases"
              value={aliasesText}
              onChange={(e) => setAliasesText(e.target.value)}
              fullWidth
              helperText="Comma-separated names people use to call the agent here, e.g. bot. Matched as whole words; the bot's own tag and replies to it always work."
            />
            <FormControlLabel control={<Switch checked={mayInitiate} onChange={(e) => setMayInitiate(e.target.checked)} />} label="Agents may start chats" />
            <FormControlLabel control={<Switch checked={maySendFiles} onChange={(e) => setMaySendFiles(e.target.checked)} />} label="Agents may send files" />
            <Typography variant="caption" color="text.secondary">Lets agents send files from their working directory to this chat. Off by default.</Typography>
            <FormControlLabel control={<Switch checked={anonymize} onChange={(e) => setAnonymize(e.target.checked)} />} label="Anonymize names" />
            <Typography variant="caption" color="text.secondary">Senders are shown to the agent as user-&lt;hash&gt; / admin-&lt;hash&gt;.</Typography>
            <OverridesEditor
              key={room.overrides ? JSON.stringify(room.overrides) : 'none'}
              value={overrides.value} presetSpec={presetSpec} serverErrors={overrideErrors}
              onChange={(value, valid) => { setOverrides({ value, valid }); setOverrideErrors(null) }}
            />
            <Button variant="contained" disabled={!overrides.valid} onClick={() => void save()} sx={{ alignSelf: 'flex-start' }}>Save</Button>
          </Box>
          <Typography component="h3" variant="subtitle1">Members</Typography>
          <ResponsiveTable
            rows={room.members}
            columns={MEMBER_COLUMNS}
            rowKey={(m) => m.user_id}
            ariaLabel="Members"
            cardLabel={(m) => `Member ${m.display_name || m.user_id}`}
          />
          <RoomMessages roomId={room.room_id} />
        </Box>
      )}
      {!room && error && <FormError error={error} />}
      <ConfirmDialog
        open={pending !== null}
        title={pending === 'remove' ? 'Remove the room rule?' : `${verb} this room?`}
        body={pending === 'remove' ? 'The room falls back to the default policy.' : `Adds a ${pending} rule for this room.`}
        confirmLabel={verb}
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      />
    </>
  )
}
