import { useEffect, useRef, useState } from 'react'
import { Check, Crop as CropIcon, RotateCw, X } from 'lucide-react'
import type { Crop, PageItem, Rotation, Sheet, SourceFiles } from '../types'
import { renderOriginal } from '../utils/pdfEngine'
import SheetPreview from './SheetPreview'
import { AppError } from '../errors'
import { errorMessage, useI18n } from '../i18n'

const fullCrop: Crop = { x: 0, y: 0, width: 1, height: 1 }

export default function EditorModal({ sheet, sources, onSave, onClose }: {
  sheet: Sheet; sources: SourceFiles; onSave: (sheet: Sheet) => void; onClose: () => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<Sheet>(() => structuredClone(sheet))
  const [active, setActive] = useState(0)
  const [error, setError] = useState<{ cause: unknown } | null>(null)
  const [start, setStart] = useState<{ x: number; y: number } | null>(null)
  const originalRef = useRef<HTMLDivElement>(null)
  const item = draft.items[active]
  useEffect(() => {
    let alive = true
    setError(null)
    renderOriginal(item, sources).then(canvas => {
      if (alive && originalRef.current) {
        const copy = document.createElement('canvas')
        copy.width = canvas.width
        copy.height = canvas.height
        const context = copy.getContext('2d')
        if (!context) throw new AppError('editorCanvasUnavailable')
        context.drawImage(canvas, 0, 0)
        originalRef.current.replaceChildren(copy)
      }
    }).catch(err => { if (alive) setError({ cause: err }) })
    return () => { alive = false }
  }, [item.sourceFileId, item.sourcePageIndex, sources])
  const update = (patch: Partial<PageItem>) => setDraft(prev => ({
    ...prev, items: prev.items.map((entry, index) => index === active ? { ...entry, ...patch } : entry),
  }))
  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }
  }
  const updateCrop = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const width = Math.abs(b.x - a.x)
    const height = Math.abs(b.y - a.y)
    if (width >= 0.01 && height >= 0.01) update({ crop: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width, height } })
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title">
      <div className="modal-header"><div><div className="eyebrow">{t('pageEditor')}</div><h2 id="editor-title">{t('editPage')}</h2></div><button className="icon-button" onClick={onClose} aria-label={t('closeEditor')}><X size={19} /></button></div>
      <div className="editor-body">
        <div className="editor-crop-area">
          <div className="editor-caption"><CropIcon size={15} /> {t('cropInstruction')} <button onClick={() => update({ crop: fullCrop })}>{t('resetCrop')}</button></div>
          <div className="crop-stage">
            <div className="crop-surface" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); setStart(point(event)) }}
              onPointerMove={event => { if (start) updateCrop(start, point(event)) }}
              onPointerUp={event => { if (start) updateCrop(start, point(event)); setStart(null) }}
              onPointerCancel={() => setStart(null)}>
              <div ref={originalRef} className="crop-original" />
              <div className="crop-selection" style={{ left: `${item.crop.x * 100}%`, top: `${item.crop.y * 100}%`, width: `${item.crop.width * 100}%`, height: `${item.crop.height * 100}%` }} />
            </div>
          </div>
          {error && <p className="error-text">{errorMessage(error.cause, 'pageLoadFailed', t)}</p>}
        </div>
        <div className="editor-controls">
          {draft.items.length > 1 && <div className="control-group"><label>{t('selectCombinedPage')}</label><div className="segment">{draft.items.map((_, i) => <button key={i} className={active === i ? 'chosen' : ''} onClick={() => setActive(i)}>{t('pageNumber', { number: i + 1 })}</button>)}</div></div>}
          <div className="control-group"><label>{t('rotation')} <span>{item.rotation}°</span></label><button className="outline-button" onClick={() => update({ rotation: ((item.rotation + 90) % 360) as Rotation })}><RotateCw size={16} /> {t('rotateClockwise')}</button></div>
          <div className="control-group"><label htmlFor="zoom">{t('zoom')} <span>{Math.round(item.scale * 100)}%</span></label><input id="zoom" type="range" min="0.5" max="2" step="0.05" value={item.scale} onChange={event => update({ scale: Number(event.target.value) })} /><div className="range-labels"><span>50%</span><span>200%</span></div></div>
          <div className="editor-live"><div className="eyebrow">{t('liveResult')}</div><SheetPreview sheet={draft} sources={sources} resolution={0.4} /></div>
          <p className="editor-help">{t('editorHelp')}</p>
        </div>
      </div>
      <div className="modal-footer"><button className="text-button" onClick={onClose}>{t('cancel')}</button><button className="primary-button" onClick={() => onSave(draft)}><Check size={16} /> {t('saveChanges')}</button></div>
    </div>
  </div>
}
