import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Eye, GripVertical, Layers2, Split, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { Sheet, SourceFiles } from '../types'
import SheetPreview from './SheetPreview'
import { useI18n } from '../i18n'

export default function PageCard({ sheet, index, sources, selected, dropHint, pendingLayout, onPreview, onEdit, onDelete, onSplit, onCombine, onCancelCombine }: {
  sheet: Sheet; index: number; sources: SourceFiles; selected: boolean
  dropHint?: 'center' | 'before' | 'after'; pendingLayout?: 'split-h' | 'split-v' | 'both'
  onPreview: () => void; onEdit: () => void; onDelete: () => void; onSplit: () => void
  onCombine: (layout: 'split-h' | 'split-v') => void; onCancelCombine: () => void
}) {
  const { t } = useI18n()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sheet.id })
  const label = sheet.items.map(item => `${item.sourcePageIndex + 1} - ${sources[item.sourceFileId]?.name ?? 'PDF'}`).join(' + ')
  return (
    <article ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      className={`page-card ${selected ? 'is-selected' : ''} ${dropHint ? `drop-${dropHint}` : ''}`}>
      <div className="card-top">
        <button className={`icon-button ${selected ? 'active' : ''}`} onClick={onPreview} title={t('preview')} aria-label={t('preview')}><Eye size={16} /></button>
        <span className="card-number">{String(index + 1).padStart(2, '0')}</span>
        <div className="card-actions">
          <button className="icon-button" onClick={onEdit} title={t('editPage')} aria-label={t('editPage')}><SlidersHorizontal size={15} /></button>
          <button className="icon-button danger" onClick={onDelete} title={t('deletePage')} aria-label={t('deletePage')}><Trash2 size={15} /></button>
        </div>
      </div>
      <div className="card-drag" {...attributes} {...listeners} aria-label={t('dragPage', { number: index + 1 })}>
        <SheetPreview sheet={sheet} sources={sources} resolution={0.4} />
        {dropHint === 'center' && <div className="merge-hint"><Layers2 size={19} /> {t('releaseCombine')} <small>{t('combineDirections')}</small></div>}
      </div>
      <div className="card-footer">
        <div className="card-label" title={label}>{label}</div>
        <div className="card-meta"><span>{t(sheet.layout === 'single' ? 'single' : 'combined')}</span><GripVertical size={14} /></div>
      </div>
      {sheet.layout !== 'single' && <button className="split-button" onClick={onSplit}><Split size={13} /> {t('splitApart')}</button>}
      {pendingLayout && <div className="combine-menu" onPointerDown={event => event.stopPropagation()}>
        <strong>{t('chooseLayout')}</strong><span>{t('combineOrder')}</span>
        {(pendingLayout === 'both' || pendingLayout === 'split-h') && <button onClick={() => onCombine('split-h')}>{t('sideBySide')} <span>→</span></button>}
        {(pendingLayout === 'both' || pendingLayout === 'split-v') && <button onClick={() => onCombine('split-v')}>{t('topBottom')} <span>↓</span></button>}
        <button className="cancel-combine" onClick={onCancelCombine}>{t('cancel')}</button>
      </div>}
    </article>
  )
}
