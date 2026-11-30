import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Tooltip from '@mui/material/Tooltip'
import { useNavigate } from 'react-router'
import { settingsPath } from '../backends/registry'
import { utc } from '../credential/credential'
import { ContextGauge } from '../ribbon/ContextGauge'
import { WINDOW_NAMES } from '../usage/quotaLabels'
import { useCurrentUsage } from '../usage/useCurrentUsage'

const SHOWN = ['five_hour', 'seven_day'] as const

/** The plan usage windows the agents run on (5-hour when reported, weekly), as top bar gauges that open the Usage section. */
export function PlanUsageGauges() {
  const windows = useCurrentUsage()?.windows
  const navigate = useNavigate()
  if (!windows) return null
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
      {SHOWN.map((key) => {
        const w = windows[key]
        if (!w) return null
        const name = `${WINDOW_NAMES[key]} plan usage ${Math.round(w.percent)}%`
        return (
          <Tooltip key={key} title={`${WINDOW_NAMES[key]}: ${Math.round(w.percent)}%, resets ${utc(w.resets_at)}`}>
            <ButtonBase aria-label={name} onClick={() => navigate(settingsPath('usage'))} sx={{ borderRadius: '50%' }}>
              <ContextGauge value={w.percent} label={name} />
            </ButtonBase>
          </Tooltip>
        )
      })}
    </Box>
  )
}
