import { useId, useRef, useState } from 'react'
import {
  Button,
  Callout,
  Dialog,
  DialogContent,
  DialogFooter,
  SegmentedControl,
  TabBar,
  Text,
  Textarea,
} from '@careylin/crystals'
import type { ExportFormat } from '../color/palette'
import { EXPORT_FORMATS, exportFilename, exportPalette, parsePalette } from '../color/palette'
import type { Gamut } from '../color/oklch'
import type { Ramp } from '../color/ramp'

interface ExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  ramps: Ramp[]
  gamut: Gamut
  /** Replaces the whole palette — import is all-or-nothing. */
  onImport: (ramps: Ramp[]) => void
}

type Tab = 'export' | 'import'

/** SVG carries colors but not ramp/step names, so it can't be read back. */
const IMPORT_FORMATS = EXPORT_FORMATS.filter((format) => format.id !== 'svg')

const FORMAT_OPTIONS = EXPORT_FORMATS.map((format) => ({
  value: format.id,
  label: format.label,
}))

/**
 * Escape, a backdrop click and the X all close it, and Crystals' `Dialog` traps
 * focus and returns it to whatever opened it.
 *
 * `DialogContent` only mounts its children while open, but this component's
 * state lives above the `Dialog`, so it is reset on each open to start fresh on
 * the Export tab with an empty import draft.
 */
export function ExportDialog({ open, onOpenChange, ramps, gamut, onImport }: ExportDialogProps) {
  const [tab, setTab] = useState<Tab>('export')
  const [format, setFormat] = useState<ExportFormat>('json')
  const [copied, setCopied] = useState(false)
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState<
    { kind: 'error' | 'ok'; message: string; warnings?: string[] } | null
  >(null)
  const [wasOpen, setWasOpen] = useState(open)
  const fileInput = useRef<HTMLInputElement>(null)
  const panelId = useId()

  // Reset on open rather than on close, so nothing visibly resets during the
  // exit fade. Adjusting during render avoids a wasted pass through an effect.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setTab('export')
      setFormat('json')
      setCopied(false)
      setDraft('')
      setStatus(null)
    }
  }

  const code = exportPalette(ramps, gamut, format)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      // Revert the label on its own; a permanently "Copied" button reads as stuck.
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const download = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = exportFilename(format)
    link.click()
    // The object URL would otherwise be held for the page's lifetime.
    URL.revokeObjectURL(url)
  }

  const runImport = () => {
    const result = parsePalette(draft)

    if ('error' in result) {
      setStatus({ kind: 'error', message: result.error })
      return
    }

    onImport(result.ramps)
    setStatus({
      kind: 'ok',
      message: `Imported ${result.ramps.length} ramp${result.ramps.length === 1 ? '' : 's'}.`,
      warnings: result.warnings,
    })
  }

  const readFile = (file: File | undefined) => {
    if (!file) return
    file.text().then((text) => {
      setDraft(text)
      setStatus(null)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" title="Palette">
        <TabBar
          aria-label="Export or import"
          size="sm"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'export', label: 'Export', 'aria-controls': `${panelId}-export` },
            { value: 'import', label: 'Import', 'aria-controls': `${panelId}-import` },
          ]}
        />

        {tab === 'export' ? (
          <div id={`${panelId}-export`} role="tabpanel" aria-label="Export" className="dialog-panel">
            <SegmentedControl
              aria-label="Export format"
              size="sm"
              options={FORMAT_OPTIONS}
              value={format}
              onChange={setFormat}
            />

            <Textarea
              mono
              readOnly
              resize="none"
              wrap="off"
              rows={14}
              aria-label="Exported palette"
              value={code}
              spellCheck={false}
            />

            <DialogFooter>
              <Text catalog className="dialog-note">
                {ramps.length} ramp{ramps.length === 1 ? '' : 's'} · OKLCH · {gamut} gamut
              </Text>
              <Button variant="secondary" onClick={download}>
                Download
              </Button>
              <Button variant="primary" onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div id={`${panelId}-import`} role="tabpanel" aria-label="Import" className="dialog-panel">
            <Text as="p" size={100} color="secondary" className="dialog-hint">
              Paste {IMPORT_FORMATS.map((format) => format.label).join(', ')}, or design-token JSON.
              Values can be any CSS color — hex, <code>rgb()</code>, <code>lch()</code>, names — and
              convert to OKLCH. Replaces the current palette.
            </Text>

            <Textarea
              mono
              resize="none"
              wrap="off"
              rows={14}
              aria-label="Palette to import"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setStatus(null)
              }}
              onPaste={() => setStatus(null)}
              placeholder={'{\n  "Green": {\n    "50": "#eef7ed",\n    "500": "#4da330"\n  }\n}'}
              spellCheck={false}
            />

            {status && (
              <Callout
                size="sm"
                tone={status.kind === 'error' ? 'negative' : 'positive'}
                role={status.kind === 'error' ? 'alert' : 'status'}
              >
                {status.message}
                {status.warnings && status.warnings.length > 0 && (
                  <ul className="dialog-warnings">
                    {status.warnings.slice(0, 6).map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                    {status.warnings.length > 6 && <li>…and {status.warnings.length - 6} more</li>}
                  </ul>
                )}
              </Callout>
            )}

            <DialogFooter>
              {/* A Button renders a <button>, so it can't wrap the file input the way
                  a <label> could; it opens the hidden input instead. */}
              <input
                ref={fileInput}
                type="file"
                accept=".json,.ts,.js,.css,.txt,application/json,text/css,text/plain"
                className="visually-hidden"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => readFile(event.target.files?.[0])}
              />
              <Button variant="secondary" onClick={() => fileInput.current?.click()}>
                Choose file
              </Button>
              <Button variant="primary" onClick={runImport} disabled={draft.trim() === ''}>
                Import
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
