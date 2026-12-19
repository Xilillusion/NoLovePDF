import { useEffect, useRef, useState } from 'react'
import type { Sheet, SourceFiles } from '../types'
import { renderSheet } from '../utils/pdfEngine'
import { errorMessage, useI18n } from '../i18n'

export default function SheetPreview({ sheet, sources, resolution, className = '' }: {
  sheet: Sheet; sources: SourceFiles; resolution: number; className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { t } = useI18n()
  const [error, setError] = useState<{ cause: unknown } | null>(null)
  useEffect(() => {
    let active = true
    setError(null)
    renderSheet(sheet, sources, resolution).then(canvas => {
      if (active && ref.current) ref.current.replaceChildren(canvas)
    }).catch(err => {
      if (active) setError({ cause: err })
    })
    return () => { active = false }
  }, [sheet, sources, resolution])
  return <div className={`sheet-preview ${className}`} ref={ref} aria-label={t('pagePreview')}>{error && <span className="render-error">{errorMessage(error.cause, 'renderFailed', t)}</span>}</div>
}
