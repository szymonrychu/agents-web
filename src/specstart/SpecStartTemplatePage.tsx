/** Settings > Spec prompt: the template the start prompt of a session launched on a spec renders from. */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useEffect, useState } from 'react'
import { getSpecStartTemplate, putSpecStartTemplate, type SpecStartTemplateView } from '../api/client'
import TemplateEditor from '../editor/TemplateEditor'
import { PageHeader } from '../layout/PageHeader'
import { previewFor } from '../sessions/previewFor'
import { FormError } from '../triggers'

const LABEL = 'Spec start prompt'
const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)))

export function SpecStartTemplatePage({ onBack }: { onBack: () => void }) {
  const [stored, setStored] = useState<SpecStartTemplateView>()
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<Error>()

  useEffect(() => {
    let live = true
    getSpecStartTemplate().then(
      (view) => {
        if (!live) return
        setStored(view)
        setText(view.template)
      },
      (e) => live && setError(asError(e)),
    )
    return () => {
      live = false
    }
  }, [])

  // An empty template restores the default on the server, so reset sends ''.
  const save = async (template: string) => {
    setSaving(true)
    setError(undefined)
    try {
      const view = await putSpecStartTemplate(template)
      setStored(view)
      setText(view.template)
    } catch (e) {
      setError(asError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <PageHeader title="Spec prompt" onBack={onBack} />
      <Typography color="text.secondary" variant="body2">
        The prompt a session gets when it is launched on a spec. Variables: spec_key, spec_title, spec_url, gate_task_key, trigger.
        {stored && ` Using the ${stored.source === 'database' ? 'saved template' : 'default'}.`}
      </Typography>
      {stored && (
        <>
          <TemplateEditor label={LABEL} value={text} onChange={setText} preview={previewFor('spec_start')} disabled={saving} />
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button variant="contained" disabled={saving || text === stored.template || text.trim() === ''} onClick={() => void save(text)}>Save</Button>
            <Button disabled={saving || stored.source === 'default'} onClick={() => void save('')}>Reset to default</Button>
          </Box>
        </>
      )}
      <FormError error={error} />
    </Box>
  )
}
