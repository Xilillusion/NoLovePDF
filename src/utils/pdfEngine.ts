import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import type { PDFPageProxy } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url'
import { degrees, PDFDocument } from 'pdf-lib'
import JSZip from 'jszip'
import type { ExportMode, PageItem, Sheet, SourceFile, SourceFiles } from '../types'
import { AppError } from '../errors'
import { toPdf } from './convertToPdf'

GlobalWorkerOptions.workerSrc = pdfWorker

const pageCache = new Map<string, Promise<HTMLCanvasElement>>()
const CACHE_LIMIT = 48

export async function loadSource(file: File): Promise<SourceFile> {
  const arrayBuffer = await toPdf(file)
  const pdfDoc = await getDocument({ data: arrayBuffer.slice(0) }).promise
  return {
    id: crypto.randomUUID(),
    name: file.name,
    size: arrayBuffer.byteLength,
    pageCount: pdfDoc.numPages,
    arrayBuffer,
    pdfDoc,
  }
}

export function newSheet(sourceFileId: string, sourcePageIndex: number): Sheet {
  return {
    id: crypto.randomUUID(),
    layout: 'single',
    items: [{
      sourceFileId,
      sourcePageIndex,
      rotation: 0,
      scale: 1,
      crop: { x: 0, y: 0, width: 1, height: 1 },
    }],
  }
}

async function getPage(item: PageItem, sources: SourceFiles): Promise<PDFPageProxy> {
  const source = sources[item.sourceFileId]
  if (!source) throw new AppError('sourceMissing')
  return source.pdfDoc.getPage(item.sourcePageIndex + 1)
}

async function cachedPage(item: PageItem, sources: SourceFiles, resolution: number) {
  const key = `${item.sourceFileId}:${item.sourcePageIndex}:${resolution}`
  const existing = pageCache.get(key)
  if (existing) {
    pageCache.delete(key)
    pageCache.set(key, existing)
    return existing
  }
  const rendering = (async () => {
    const page = await getPage(item, sources)
    const viewport = page.getViewport({ scale: resolution })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const context = canvas.getContext('2d')
    if (!context) throw new AppError('canvasUnavailable')
    await page.render({ canvasContext: context, viewport }).promise
    return canvas
  })()
  if (resolution > 1.5) return rendering
  pageCache.set(key, rendering)
  rendering.catch(() => pageCache.delete(key))
  if (pageCache.size > CACHE_LIMIT) {
    const oldest = pageCache.keys().next().value
    if (oldest) pageCache.delete(oldest)
  }
  return rendering
}

export function clearSourceCache(sourceId: string) {
  for (const key of pageCache.keys()) {
    if (key.startsWith(`${sourceId}:`)) pageCache.delete(key)
  }
}

type ItemGeometry = { item: PageItem; page: PDFPageProxy; width: number; height: number }
type PositionedItem = ItemGeometry & { x: number; y: number }

async function geometry(sheet: Sheet, sources: SourceFiles) {
  const items: ItemGeometry[] = await Promise.all(sheet.items.map(async item => {
    const page = await getPage(item, sources)
    const viewport = page.getViewport({ scale: 1 })
    const w = viewport.width * item.crop.width * item.scale
    const h = viewport.height * item.crop.height * item.scale
    const sideways = item.rotation === 90 || item.rotation === 270
    return { item, page, width: sideways ? h : w, height: sideways ? w : h }
  }))
  if (!items.length || (sheet.layout === 'single' && items.length !== 1)) {
    throw new AppError('invalidLayout')
  }
  const width = sheet.layout === 'split-h'
    ? items.reduce((sum, item) => sum + item.width, 0)
    : Math.max(...items.map(item => item.width))
  const height = sheet.layout === 'split-v'
    ? items.reduce((sum, item) => sum + item.height, 0)
    : Math.max(...items.map(item => item.height))
  let horizontalOffset = 0
  let verticalOffset = 0
  const positioned: PositionedItem[] = items.map(item => {
    const positionedItem = {
      ...item,
      x: sheet.layout === 'split-h' ? horizontalOffset : (width - item.width) / 2,
      y: sheet.layout === 'split-v' ? verticalOffset : (height - item.height) / 2,
    }
    horizontalOffset += item.width
    verticalOffset += item.height
    return positionedItem
  })
  return { width, height, items: positioned }
}

export async function renderSheet(sheet: Sheet, sources: SourceFiles, resolution: number): Promise<HTMLCanvasElement> {
  const layout = await geometry(sheet, sources)
  // Avoid exceeding browser canvas limits for unusually large pages or zoom levels.
  const safeResolution = Math.min(resolution, 8192 / layout.width, 8192 / layout.height, Math.sqrt(32000000 / (layout.width * layout.height)))
  if (!Number.isFinite(safeResolution) || safeResolution <= 0) throw new AppError('invalidPageSize')
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(layout.width * safeResolution))
  canvas.height = Math.max(1, Math.ceil(layout.height * safeResolution))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AppError('canvasUnavailable')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (const entry of layout.items) {
    const { item } = entry
    // Use fixed rendering buckets for source bitmaps.
    const bucket = safeResolution <= 0.5 ? 0.4 : safeResolution <= 1 ? 1 : safeResolution <= 1.5 ? 1.5 : 3
    const viewport = entry.page.getViewport({ scale: 1 })
    const sourceResolution = Math.min(bucket, 8192 / viewport.width, 8192 / viewport.height, Math.sqrt(32000000 / (viewport.width * viewport.height)))
    const image = await cachedPage(item, sources, sourceResolution)
    const { crop } = item
    const x = entry.x * safeResolution
    const y = entry.y * safeResolution
    const w = entry.width * safeResolution
    const h = entry.height * safeResolution
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate(item.rotation * Math.PI / 180)
    const sideways = item.rotation === 90 || item.rotation === 270
    const drawWidth = sideways ? h : w
    const drawHeight = sideways ? w : h
    ctx.drawImage(image, crop.x * image.width, crop.y * image.height, crop.width * image.width, crop.height * image.height,
      -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
    ctx.restore()
  }
  return canvas
}

export async function renderOriginal(item: PageItem, sources: SourceFiles) {
  return cachedPage(item, sources, 1)
}

function jpegBytes(canvas: HTMLCanvasElement, quality: number) {
  const data = canvas.toDataURL('image/jpeg', quality)
  const encoded = data.slice(data.indexOf(',') + 1)
  return Math.floor(encoded.length * 3 / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0)
}

export function estimateVector(sheets: Sheet[], sources: SourceFiles) {
  return sheets.reduce((sum, sheet) => sum + sheet.items.reduce((subtotal, item) => {
    const source = sources[item.sourceFileId]
    return subtotal + (source ? source.size / source.pageCount : 0)
  }, 0), 0)
}

export async function estimateCompressed(sheets: Sheet[], sources: SourceFiles, quality: number) {
  if (!sheets.length) return 0
  const shuffled = [...sheets].sort(() => Math.random() - 0.5)
  const samples = shuffled.slice(0, Math.min(2, sheets.length))
  const sizes = await Promise.all(samples.map(async sheet => jpegBytes(await renderSheet(sheet, sources, 1.5), quality)))
  return sizes.reduce((a, b) => a + b, 0) / sizes.length * sheets.length
}

export async function exportPdf(
  sheets: Sheet[], sources: SourceFiles, mode: ExportMode, quality: number,
  onProgress: (done: number, total: number) => void,
) {
  const output = await PDFDocument.create()
  const loaded = new Map<string, PDFDocument>()
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i]
    const layout = await geometry(sheet, sources)
    const outPage = output.addPage([layout.width, layout.height])
    if (mode === 'compressed') {
      const canvas = await renderSheet(sheet, sources, 1.5)
      const image = await output.embedJpg(canvas.toDataURL('image/jpeg', quality))
      outPage.drawImage(image, { x: 0, y: 0, width: layout.width, height: layout.height })
    } else {
      for (const entry of layout.items) {
        const { item, page } = entry
        let sourceDoc = loaded.get(item.sourceFileId)
        if (!sourceDoc) {
          sourceDoc = await PDFDocument.load(sources[item.sourceFileId].arrayBuffer.slice(0))
          loaded.set(item.sourceFileId, sourceDoc)
        }
        const viewport = page.getViewport({ scale: 1 })
        const { crop } = item
        // PDF.js converts top-left viewport coordinates into the PDF's bottom-left space.
        const p1 = viewport.convertToPdfPoint(crop.x * viewport.width, crop.y * viewport.height)
        const p2 = viewport.convertToPdfPoint((crop.x + crop.width) * viewport.width, (crop.y + crop.height) * viewport.height)
        const left = Math.min(p1[0], p2[0])
        const bottom = Math.min(p1[1], p2[1])
        const right = Math.max(p1[0], p2[0])
        const top = Math.max(p1[1], p2[1])
        const sourcePage = sourceDoc.getPage(item.sourcePageIndex)
        if (!sourcePage.node.Contents()) continue
        const [embedded] = await output.embedPages([sourcePage], [{ left, bottom, right, top }])
        const rotation = ((viewport.rotation + item.rotation) % 360 + 360) % 360
        const x = entry.x
        const y = layout.height - entry.y - entry.height
        const offsets: Record<number, [number, number]> = {
          0: [0, 0], 90: [0, entry.height], 180: [entry.width, entry.height], 270: [entry.width, 0],
        }
        const offset = offsets[rotation]
        if (!offset) throw new AppError('unsupportedRotation')
        outPage.drawPage(embedded, {
          x: x + offset[0], y: y + offset[1],
          width: (right - left) * item.scale, height: (top - bottom) * item.scale,
          rotate: degrees(-rotation),
        })
      }
    }
    onProgress(i + 1, sheets.length)
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  return output.save()
}

export async function exportPng(
  sheets: Sheet[], sources: SourceFiles, quality: number, onProgress: (done: number, total: number) => void,
): Promise<Blob> {
  const zip = sheets.length > 1 ? new JSZip() : null
  let single: Blob | null = null
  for (let i = 0; i < sheets.length; i++) {
    const canvas = await renderSheet(sheets[i], sources, 2 * quality)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new AppError('pngEncodingFailed')), 'image/png')
    })
    if (zip) {
      zip.file(`page-${String(i + 1).padStart(String(sheets.length).length, '0')}.png`, await blob.arrayBuffer())
    } else {
      single = blob
    }
    onProgress(i + 1, sheets.length)
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  if (zip) return zip.generateAsync({ type: 'blob' })
  if (!single) throw new AppError('invalidLayout')
  return single
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
