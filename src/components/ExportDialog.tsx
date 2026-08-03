import { useState } from 'react'
import type { ExportFormat } from '../color/palette'
import { EXPORT_FORMATS, exportFilename, exportPalette, parsePalette } from '../color/palette'
import type { Gamut } from '../color/oklch'
import type { Ramp } from '../color/ramp'

interface ExportDialogProps {
  ramps: Ramp[]
  gamut: Gamut
  onClose: () => void
  /** Replaces the whole palette — import is all-or-nothing. */
  onImport: (ramps: Ramp[]) => void
}

type Tab = 'export' | 'import'

/** SVG carries colors but not ramp/step names, so it can't be read back. */
const IMPORT_FORMATS = EXPORT_FORMATS.filter((format) => format.id !== 'svg')

export function ExportDialog({ ramps, gamut, onClose, onImport }: ExportDialogProps) {
  const [tab, setTab] = useState<Tab>('export')
  const [format, setFormat] = useState<ExportFormat>('json')
  const [copied, setCopied] = useState(false)
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState<
    { kind: 'error' | 'ok'; message: string; warnings?: string[] } | null
  >(null)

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
    <div
      className="dialog-backdrop"
      // Clicking the backdrop dismisses, but a click inside the panel must not
      // bubble up and close it.
      onClick={onClose}
      role="presentation"
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Export and import palette"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose()
        }}
      >
        <header className="dialog-header">
          <div className="dialog-tabs">
            {(['export', 'import'] as Tab[]).map((option) => (
              <button
                key={option}
                type="button"
                className={`dialog-tab${tab === option ? ' is-active' : ''}`}
                onClick={() => setTab(option)}
                aria-pressed={tab === option}
              >
                {option === 'export' ? 'Export' : 'Import'}
              </button>
            ))}
          </div>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        {tab === 'export' ? (
          <>
            <div className="dialog-formats">
              {EXPORT_FORMATS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`format-chip${format === option.id ? ' is-active' : ''}`}
                  onClick={() => setFormat(option.id)}
                  aria-pressed={format === option.id}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <textarea className="dialog-code" value={code} readOnly spellCheck={false} />

            <footer className="dialog-actions">
              <span className="dialog-note">
                {ramps.length} ramp{ramps.length === 1 ? '' : 's'} · OKLCH · {gamut} gamut
              </span>
              <button type="button" className="dialog-button" onClick={download}>
                Download
              </button>
              <button type="button" className="dialog-button is-primary" onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </footer>
          </>
        ) : (
          <>
            <p className="dialog-note dialog-hint">
              Paste {IMPORT_FORMATS.map((format) => format.label).join(', ')}, or design-token
              JSON. Values can be any CSS color — hex, <code>rgb()</code>, <code>lch()</code>,
              names — and convert to OKLCH. Replaces the current palette.
            </p>

            <textarea
              className="dialog-code"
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
              <div className={`dialog-status${status.kind === 'error' ? ' is-error' : ''}`}>
                {status.message}
                {status.warnings && status.warnings.length > 0 && (
                  <ul className="dialog-warnings">
                    {status.warnings.slice(0, 6).map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                    {status.warnings.length > 6 && (
                      <li>…and {status.warnings.length - 6} more</li>
                    )}
                  </ul>
                )}
              </div>
            )}

            <footer className="dialog-actions">
              <label className="dialog-button">
                Choose file
                <input
                  type="file"
                  accept=".json,.ts,.js,.css,.txt,application/json,text/css,text/plain"
                  className="visually-hidden"
                  onChange={(event) => readFile(event.target.files?.[0])}
                />
              </label>
              <button
                type="button"
                className="dialog-button is-primary"
                onClick={runImport}
                disabled={draft.trim() === ''}
              >
                Import
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
