import { X, ScanEye } from 'lucide-react'
import type { Sheet, SourceFiles } from '../types'
import SheetPreview from './SheetPreview'
import { useI18n } from '../i18n'

export default function PreviewSidebar({ sheet, sources, index, onClose }: {
  sheet: Sheet; sources: SourceFiles; index: number; onClose: () => void
}) {
  const { t } = useI18n()
  return <aside className="preview-sidebar">
    <div className="sidebar-header">
      <div><div className="eyebrow"><ScanEye size={13} /> {t('livePreview')}</div><h2>{t('pagePreview')}</h2></div>
      <button className="icon-button" onClick={onClose} aria-label={t('closePreview')}><X size={18} /></button>
    </div>
    <div className="sidebar-detail"><span>{t('pageNumber', { number: String(index + 1).padStart(2, '0') })}</span><span>{t(sheet.layout === 'single' ? 'single' : 'combined')}</span></div>
    <div className="preview-stage"><SheetPreview sheet={sheet} sources={sources} resolution={1.5} /></div>
    <div className="sidebar-note">{t('previewNote')}</div>
  </aside>
}
