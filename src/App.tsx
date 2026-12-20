import { useRef, useState } from 'react'
import {
  DndContext, PointerSensor, pointerWithin, useSensor, useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent, DragMoveEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, rectSortingStrategy } from '@dnd-kit/sortable'
import { FilePlus2, FileText, Layers2, LockKeyhole, Plus, Sparkles, Upload, X } from 'lucide-react'
import logo from '../no-love-pdf.ico'
import { errorMessage, useI18n } from './i18n'
import type { ExportFormat, ExportMode, Sheet, SourceFile, SourceFiles } from './types'
import { exportPdf, exportPng, formatSize, loadSource, newSheet } from './utils/pdfEngine'
import { isSupportedFile, supportedFiles } from './utils/convertToPdf'
import PageCard from './components/PageCard'
import EditorModal from './components/EditorModal'
import PreviewModal from './components/PreviewModal'
import ExportBar from './components/ExportBar'

type Hint = { id: string; position: 'center' | 'before' | 'after' }
type DisplayError =
  | { kind: 'invalidFile'; name: string }
  | { kind: 'openFailed'; name: string; error: unknown }
  | { kind: 'addFailed' | 'exportFailed'; error: unknown }

export default function App() {
  const { language, setLanguage, t } = useI18n()
  const [sources, setSources] = useState<SourceFiles>({})
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [hint, setHint] = useState<Hint | null>(null)
  const [pending, setPending] = useState<{ source: string; target: string } | null>(null)
  const [mode, setMode] = useState<ExportMode>('vector')
  const [quality, setQuality] = useState(0.75)
  const [exporting, setExporting] = useState<ExportFormat | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [errors, setErrors] = useState<DisplayError[]>([])
  const [loading, setLoading] = useState(false)
  const [draggingFiles, setDraggingFiles] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const queue = useRef(Promise.resolve())
  const queuedCount = useRef(0)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const selected = sheets.find(sheet => sheet.id === previewId)
  const editing = sheets.find(sheet => sheet.id === editingId)
  const totalItems = sheets.reduce((sum, sheet) => sum + sheet.items.length, 0)
  const usedSourceIds = new Set(sheets.flatMap(sheet => sheet.items.map(item => item.sourceFileId)))
  const totalSize = [...usedSourceIds].reduce((sum, id) => sum + (sources[id]?.size ?? 0), 0)

  function addFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList)
    if (!files.length) return
    queuedCount.current++
    setLoading(true)
    queue.current = queue.current.then(async () => {
      const loaded: SourceFile[] = []
      const failures: DisplayError[] = []
      for (const file of files) {
        if (!isSupportedFile(file)) {
          failures.push({ kind: 'invalidFile', name: file.name })
          continue
        }
        try { loaded.push(await loadSource(file)) } catch (err) {
          failures.push({ kind: 'openFailed', name: file.name, error: err })
        }
      }
      if (loaded.length) {
        setSources(previous => ({ ...previous, ...Object.fromEntries(loaded.map(source => [source.id, source])) }))
        setSheets(previous => [...previous, ...loaded.flatMap(source => Array.from({ length: source.pageCount }, (_, i) => newSheet(source.id, i)))])
      }
      if (failures.length) setErrors(failures)
    }).catch(err => setErrors([{ kind: 'addFailed', error: err }])).finally(() => {
      queuedCount.current--
      if (!queuedCount.current) setLoading(false)
    })
  }

  function getHint(event: DragMoveEvent | DragEndEvent): Hint | null {
    if (!event.over || event.active.id === event.over.id) return null
    const original = event.activatorEvent
    if (!('clientX' in original) || !('clientY' in original)) return null
    const pointerX = Number(original.clientX) + event.delta.x
    const pointerY = Number(original.clientY) + event.delta.y
    const rect = event.over.rect
    const x = (pointerX - rect.left) / rect.width
    const y = (pointerY - rect.top) / rect.height
    const source = sheets.find(sheet => sheet.id === event.active.id)
    const target = sheets.find(sheet => sheet.id === event.over?.id)
    const center = x > 0.25 && x < 0.75 && y > 0.25 && y < 0.75
    const canCombine = source?.layout === 'single' && (target?.layout === 'single' || target?.layout === 'split-h' || target?.layout === 'split-v')
    return { id: String(event.over.id), position: center && canCombine ? 'center' : x < 0.5 ? 'before' : 'after' }
  }
  function onDragEnd(event: DragEndEvent) {
    const drop = getHint(event)
    setHint(null)
    if (!drop) return
    if (drop.position === 'center') {
      setPending({ source: String(event.active.id), target: drop.id })
      return
    }
    setSheets(previous => {
      const from = previous.findIndex(sheet => sheet.id === event.active.id)
      const target = previous.findIndex(sheet => sheet.id === drop.id)
      if (from < 0 || target < 0) return previous
      const insertion = target + (drop.position === 'after' ? 1 : 0)
      const to = insertion > from ? insertion - 1 : insertion
      return arrayMove(previous, from, to)
    })
  }
  function combine(layout: 'split-h' | 'split-v') {
    if (!pending) return
    setSheets(previous => {
      const first = previous.find(sheet => sheet.id === pending.target)
      const second = previous.find(sheet => sheet.id === pending.source)
      if (!first || !second || second.layout !== 'single') return previous
      const effectiveLayout = first.layout === 'single' ? layout : first.layout
      if (first.layout !== 'single' && effectiveLayout !== layout) return previous
      return previous
        .filter(sheet => sheet.id !== second.id)
        .map(sheet => sheet.id === first.id
          ? { ...first, layout: effectiveLayout, items: [...first.items, ...second.items] }
          : sheet)
    })
    setPreviewId(pending.target)
    setPending(null)
  }
  function split(id: string) {
    setSheets(previous => previous.flatMap(sheet => sheet.id === id
      ? sheet.items.map((item, index) => ({ id: index === 0 ? sheet.id : crypto.randomUUID(), layout: 'single' as const, items: [item] }))
      : [sheet]))
  }
  async function download(format: ExportFormat) {
    setExporting(format)
    setErrors([])
    setProgress(null)
    try {
      const onProgress = (done: number, total: number) => setProgress({ done, total })
      const blob = format === 'png'
        ? await exportPng(sheets, sources, quality, onProgress)
        : new Blob([Uint8Array.from(await exportPdf(sheets, sources, mode, quality, onProgress)).buffer], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `NoLovePDF.${format === 'png' && sheets.length > 1 ? 'zip' : format}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (err) {
      setErrors([{ kind: 'exportFailed', error: err }])
    } finally { setExporting(null) }
  }
  return <div className="app-shell" onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDraggingFiles(true) } }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDraggingFiles(false) }}
    onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); setDraggingFiles(false); addFiles(event.dataTransfer.files) } }}>
    <header className="topbar"><div className="topbar-inner">
      <a className="brand" href={import.meta.env.BASE_URL} aria-label={t('home')}><span>No</span><img className="brand-icon" src={logo} alt="" /><span className="brand-pdf">PDF</span></a>
      <div className="brand-badge"><span /> {t('badge')}</div>
      <div className="top-spacer" /><span className="top-privacy"><LockKeyhole size={13} /> {t('privacyHeader')}</span>
      <div className="language-switch" role="group" aria-label="Language / 语言">
        <button type="button" className={language === 'en' ? 'active' : ''} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
        <button type="button" className={language === 'zh' ? 'active' : ''} aria-pressed={language === 'zh'} onClick={() => setLanguage('zh')}>中文</button>
      </div>
    </div></header>
    <main className="main-wrap">
      <input ref={inputRef} type="file" accept={supportedFiles} multiple hidden onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = '' }} />
      {errors.length > 0 && <div className="alert" role="alert"><span>{errors.map(error => {
        if (error.kind === 'invalidFile') return t('invalidFile', { name: error.name })
        if (error.kind === 'openFailed') return `${error.name}: ${errorMessage(error.error, 'openFailed', t)}`
        return errorMessage(error.error, error.kind, t)
      }).join('; ')}</span><button onClick={() => setErrors([])} aria-label={t('closeError')}><X size={16} /></button></div>}
      {!sheets.length ? <div className="empty-layout">
        <div className="empty-copy"><div className="section-kicker"><span className="kicker-line" /> {t('workbench')}</div>
          <h1>{t('heroFirst')}<br /><em>{t('heroSecond')}</em><br /><em>{t('heroThird')}</em></h1>
          <p className="hero-subtitle">{t('heroSubtitle')}</p>
          <p className="hero-description">{t('heroDescriptionFirst')}<br />{t('heroDescriptionSecond')}</p>
          <div className="hero-features"><span><LockKeyhole size={14} /> {t('localProcessing')}</span><span><Sparkles size={14} /> {t('freeUnlimited')}</span></div>
        </div>
        <div className={`upload-zone ${draggingFiles ? 'dragging' : ''}`} onClick={() => inputRef.current?.click()} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click() }} role="button" tabIndex={0}>
          <div className="upload-corner corner-tl" /><div className="upload-corner corner-tr" /><div className="upload-corner corner-bl" /><div className="upload-corner corner-br" />
          <div className="upload-art"><div className="paper paper-back"><span /></div><div className="paper paper-front"><FileText size={31} strokeWidth={1.3} /><i /><i /><i /></div><div className="upload-bubble"><Upload size={19} /></div></div>
          <h2>{loading ? t('openingPdf') : t('dropPdfs')}</h2><p>{t('selectMultiple')}</p>
          <button className="primary-button" onClick={event => { event.stopPropagation(); inputRef.current?.click() }}><FilePlus2 size={16} /> {t('selectPdf')}</button>
          <div className="upload-foot"><LockKeyhole size={12} /> {t('filesStay')}</div>
        </div>
      </div> : <>
        <div className="workspace-heading"><div><div className="section-kicker"><span className="kicker-line" /> {t('yourWorkspace')}</div><h1>{t('workspaceTitle')}<span className="heading-dot">.</span></h1><p>{t('workspaceDescription')}</p></div><div className="workspace-stats"><span>{t(usedSourceIds.size === 1 ? 'fileCountOne' : 'filesCount', { count: usedSourceIds.size })}</span><i /><span>{t(sheets.length === 1 ? 'sheetCountOne' : 'sheetsCount', { count: sheets.length })}</span><i /><span>{formatSize(totalSize)}</span></div></div>
        <div className="work-layout"><div className="work-main">
          <div className="grid-heading"><div><h2>{t('organizePages')} <span>{sheets.length}</span></h2><p>{t('gridHelp')}</p></div><div className="grid-tip"><Layers2 size={15} /> {t(totalItems === 1 ? 'originalPageOne' : 'originalPages', { count: totalItems })}</div></div>
          <DndContext sensors={sensors} collisionDetection={pointerWithin} accessibility={{
            screenReaderInstructions: { draggable: t('dragInstructions') },
            announcements: {
              onDragStart: ({ active }) => t('dragStarted', { number: sheets.findIndex(sheet => sheet.id === active.id) + 1 }),
              onDragOver: ({ active, over }) => {
                const number = sheets.findIndex(sheet => sheet.id === active.id) + 1
                return over ? t('dragOver', { number, target: sheets.findIndex(sheet => sheet.id === over.id) + 1 }) : t('dragOutside', { number })
              },
              onDragEnd: ({ active, over }) => {
                const number = sheets.findIndex(sheet => sheet.id === active.id) + 1
                return over ? t('dragDropped', { number, target: sheets.findIndex(sheet => sheet.id === over.id) + 1 }) : t('dragEnded', { number })
              },
              onDragCancel: ({ active }) => t('dragCancelled', { number: sheets.findIndex(sheet => sheet.id === active.id) + 1 }),
            },
          }} onDragStart={() => setPending(null)} onDragMove={event => setHint(getHint(event))} onDragCancel={() => setHint(null)} onDragEnd={onDragEnd}>
            <SortableContext items={sheets.map(sheet => sheet.id)} strategy={rectSortingStrategy}>
              <div className="page-grid">{sheets.map((sheet, index) => {
                const pendingSource = pending ? sheets.find(entry => entry.id === pending.source) : undefined
                const pendingLayout = pending?.target === sheet.id
                  ? sheet.layout === 'split-h' ? 'split-h' : sheet.layout === 'split-v' ? 'split-v' : pendingSource?.layout === 'single' ? 'both' : undefined
                  : undefined
                return <PageCard key={sheet.id} sheet={sheet} index={index} sources={sources} selected={previewId === sheet.id} dropHint={hint?.id === sheet.id ? hint.position : undefined} pendingLayout={pendingLayout}
                onPreview={() => setPreviewId(previewId === sheet.id ? null : sheet.id)} onEdit={() => setEditingId(sheet.id)}
                onDelete={() => { setSheets(previous => previous.filter(entry => entry.id !== sheet.id)); if (previewId === sheet.id) setPreviewId(null); setPending(null) }}
                onSplit={() => split(sheet.id)} onCombine={combine} onCancelCombine={() => setPending(null)} />
              })}
                <button className="add-card" onClick={() => inputRef.current?.click()}><span><Plus size={21} /></span><strong>{loading ? t('openingPdf') : t('addPdf')}</strong><small>{t('addPages')}</small></button>
              </div>
            </SortableContext>
          </DndContext>
        </div></div>
        <ExportBar sheets={sheets} sources={sources} mode={mode} setMode={setMode} quality={quality} setQuality={setQuality} exporting={exporting} progress={progress ? t('exporting', progress) : t('preparing')} onExport={download} />
      </>}
    </main>
    {selected && <PreviewModal sheet={selected} sources={sources} onClose={() => setPreviewId(null)} />}
    {editing && <EditorModal sheet={editing} sources={sources} onClose={() => setEditingId(null)} onSave={sheet => { setSheets(previous => previous.map(entry => entry.id === sheet.id ? sheet : entry)); setEditingId(null) }} />}
    {draggingFiles && <div className="file-drop-overlay"><Upload size={30} /><strong>{t('dropToAdd')}</strong><span>{t('localOnly')}</span></div>}
  </div>
}
