import { useEffect, useState } from 'react'
import { ArrowDownToLine, FileOutput, LoaderCircle, LockKeyhole } from 'lucide-react'
import type { ExportMode, Sheet, SourceFiles } from '../types'
import { estimateCompressed, estimateVector, formatSize } from '../utils/pdfEngine'
import { errorMessage, useI18n } from '../i18n'

export default function ExportBar({ sheets, sources, mode, setMode, quality, setQuality, exporting, progress, onExport }: {
  sheets: Sheet[]; sources: SourceFiles; mode: ExportMode; setMode: (mode: ExportMode) => void
  quality: number; setQuality: (quality: number) => void; exporting: boolean; progress: string; onExport: () => void
}) {
  const { t } = useI18n()
  const [estimate, setEstimate] = useState<number | null>(null)
  const [error, setError] = useState<{ cause: unknown } | null>(null)
  useEffect(() => {
    let active = true
    setError(null)
    if (!sheets.length) { setEstimate(null); return }
    if (mode === 'vector') { setEstimate(estimateVector(sheets, sources)); return }
    setEstimate(null)
    const timer = window.setTimeout(() => {
      estimateCompressed(sheets, sources, quality).then(value => { if (active) setEstimate(value) }).catch(err => {
        if (active) setError({ cause: err })
      })
    }, 450)
    return () => { active = false; window.clearTimeout(timer) }
  }, [sheets, sources, mode, quality])
  const baseline = estimateVector(sheets, sources)
  const saved = estimate !== null && baseline > 0 ? Math.round((1 - estimate / baseline) * 100) : 0
  return <section className="export-panel">
    <div className="export-intro"><div className="export-icon"><FileOutput size={20} /></div><div><h2>{t('ready')}</h2><p>{t('exportIntro')}</p></div></div>
    <div className="export-settings">
      <div className="export-label">{t('exportMode')}</div>
      <div className="mode-row"><button className={mode === 'vector' ? 'mode active' : 'mode'} onClick={() => setMode('vector')}>{t('vector')} <span>{t('selectableText')}</span></button><button className={mode === 'compressed' ? 'mode active' : 'mode'} onClick={() => setMode('compressed')}>{t('compressed')} <span>{t('sharing')}</span></button></div>
      {mode === 'compressed' && <div className="quality-control"><label htmlFor="quality">{t('quality')} <strong>{Math.round(quality * 100)}%</strong></label><input id="quality" type="range" min="10" max="100" step="1" value={Math.round(quality * 100)} onChange={event => setQuality(Number(event.target.value) / 100)} /></div>}
      {mode === 'vector' && <div className="export-caveat">{t('vectorCaveat')}</div>}
    </div>
    <div className="export-action"><div className="estimate">{error ? errorMessage(error.cause, 'estimateFailed', t) : (estimate === null ? t(sheets.length ? 'estimating' : 'addToStart') : `${t('estimated', { size: formatSize(estimate) })}${mode === 'compressed' && saved > 0 ? t('saved', { percent: saved }) : ''}`)}</div><button className="primary-button export-button" disabled={!sheets.length || exporting} onClick={onExport}>{exporting ? <LoaderCircle className="spin" size={17} /> : <ArrowDownToLine size={17} />}{exporting ? progress : t('exportPdf')}</button><div className="export-privacy"><LockKeyhole size={12} /> {t('neverLeaves')}</div></div>
  </section>
}
