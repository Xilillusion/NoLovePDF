import type { PDFDocumentProxy } from 'pdfjs-dist'

export type Rotation = 0 | 90 | 180 | 270
export type Crop = { x: number; y: number; width: number; height: number }

export interface PageItem {
  sourceFileId: string
  sourcePageIndex: number
  rotation: Rotation
  scale: number
  crop: Crop
}

export interface Sheet {
  id: string
  layout: 'single' | 'split-h' | 'split-v'
  items: PageItem[]
}

export interface SourceFile {
  id: string
  name: string
  size: number
  pageCount: number
  arrayBuffer: ArrayBuffer
  pdfDoc: PDFDocumentProxy
}

export type SourceFiles = Record<string, SourceFile>
export type ExportMode = 'vector' | 'compressed'
export type ExportFormat = 'pdf' | 'png'
