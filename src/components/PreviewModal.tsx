import { useEffect, useRef, useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import type { Sheet, SourceFiles } from '../types'
import SheetPreview from './SheetPreview'
import { useI18n } from '../i18n'

export default function PreviewModal({ sheet, sources, onClose }: {
  sheet: Sheet; sources: SourceFiles; onClose: () => void
}) {
  const { t } = useI18n()
  const closeRef = useRef<HTMLButtonElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  function boundedPan(position: { x: number; y: number }, scale: number) {
    const stage = stageRef.current
    const canvas = stage?.querySelector('canvas')
    if (!stage || !canvas) return position
    const fit = Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height)
    const maxX = Math.max(0, (stage.clientWidth + canvas.width * fit * scale) / 2 - 40)
    const maxY = Math.max(0, (stage.clientHeight + canvas.height * fit * scale) / 2 - 40)
    return { x: Math.max(-maxX, Math.min(maxX, position.x)), y: Math.max(-maxY, Math.min(maxY, position.y)) }
  }
  function changeZoom(next: number) {
    const scale = Math.max(0.5, Math.min(4, next))
    setZoom(scale)
    setPan(previous => boundedPan(previous, scale))
  }
  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="editor-modal preview-modal" role="dialog" aria-modal="true" aria-labelledby="preview-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose() }
      if (event.key === 'Tab') {
        const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'))
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }}>
      <div className="modal-header preview-header">
        <h2 id="preview-title">{t('pagePreview')}</h2>
        <div className="preview-toolbar" role="group" aria-label={t('zoom')}>
          <button className="icon-button" onClick={() => changeZoom(zoom - 0.25)} disabled={zoom <= 0.5} aria-label={t('zoomOut')} title={t('zoomOut')}><Minus size={18} /></button>
          <button className="preview-reset" onClick={resetView} aria-label={t('resetPreview')} title={t('resetPreview')}>{Math.round(zoom * 100)}%</button>
          <button className="icon-button" onClick={() => changeZoom(zoom + 0.25)} disabled={zoom >= 4} aria-label={t('zoomIn')} title={t('zoomIn')}><Plus size={18} /></button>
        </div>
        <button ref={closeRef} className="icon-button" onClick={onClose} aria-label={t('closePreview')}><X size={18} /></button>
      </div>
      <div ref={stageRef} className={`preview-stage ${dragging ? 'is-panning' : ''}`} role="region" aria-label={t('previewPanHelp')} tabIndex={0}
        onKeyDown={event => {
          const movement: Record<string, [number, number]> = { ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] }
          const delta = movement[event.key]
          if (delta) {
            event.preventDefault()
            setPan(previous => boundedPan({ x: previous.x + delta[0], y: previous.y + delta[1] }, zoom))
          }
        }}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }
          setDragging(true)
        }}
        onPointerMove={event => {
          const start = drag.current
          if (!start || start.pointerId !== event.pointerId) return
          setPan(boundedPan({ x: start.panX + event.clientX - start.x, y: start.panY + event.clientY - start.y }, zoom))
        }}
        onPointerUp={event => {
          if (drag.current?.pointerId !== event.pointerId) return
          drag.current = null
          setDragging(false)
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onLostPointerCapture={() => { drag.current = null; setDragging(false) }}>
        <div className="preview-content" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <SheetPreview sheet={sheet} sources={sources} resolution={zoom > 1.5 ? 3 : 1.5} />
        </div>
      </div>
    </div>
  </div>
}
