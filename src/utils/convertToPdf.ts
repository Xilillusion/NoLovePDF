import { PDFDocument } from 'pdf-lib'

export const supportedFiles = '.pdf,.jpg,.jpeg,.png,.docx,.xlsx,.pptx'

export function isSupportedFile(file: File) {
  return /\.(pdf|jpe?g|png|docx|xlsx|pptx)$/i.test(file.name) || file.type === 'application/pdf'
}

async function addCanvas(pdf: PDFDocument, canvas: HTMLCanvasElement, width: number, height: number) {
  const image = await pdf.embedPng(canvas.toDataURL('image/png'))
  const page = pdf.addPage([width, height])
  page.drawImage(image, { x: 0, y: 0, width, height })
}

async function convertImage(bytes: ArrayBuffer, isPng: boolean) {
  const pdf = await PDFDocument.create()
  const image = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes)
  const scale = Math.min(0.75, 14400 / image.width, 14400 / image.height)
  const width = image.width * scale
  const height = image.height * scale
  const page = pdf.addPage([width, height])
  page.drawImage(image, { x: 0, y: 0, width, height })
  return pdf.save()
}

async function convertWord(bytes: ArrayBuffer) {
  const [{ renderAsync }, { default: html2canvas }] = await Promise.all([
    import('docx-preview'), import('html2canvas'),
  ])
  const container = document.createElement('div')
  Object.assign(container.style, { position: 'fixed', left: '-100000px', top: '0', width: '1000px', background: 'white' })
  document.body.appendChild(container)
  try {
    await renderAsync(bytes, container, undefined, {
      ignoreLastRenderedPageBreak: false,
      renderAltChunks: false,
      useBase64URL: true,
    })
    await document.fonts.ready
    await Promise.all(Array.from(container.querySelectorAll('img'), image => image.decode()))
    const pages = Array.from(container.querySelectorAll<HTMLElement>('section.docx'))
    if (!pages.length) throw new Error('The document has no pages.')
    const pdf = await PDFDocument.create()
    for (const page of pages) {
      const width = page.offsetWidth
      const height = parseFloat(getComputedStyle(page).minHeight) || page.offsetHeight
      if (!width || !height) throw new Error('The document has an invalid page size.')
      const contentHeight = Math.max(height, page.scrollHeight)
      for (let y = 0; y < contentHeight; y += height) {
        const canvas = await html2canvas(page, {
          backgroundColor: '#ffffff', scale: 1.5, x: 0, y, width, height,
          logging: false,
        })
        await addCanvas(pdf, canvas, width * 0.75, height * 0.75)
      }
    }
    return pdf.save()
  } finally {
    container.remove()
  }
}

async function convertSlides(bytes: ArrayBuffer) {
  const [{ Presentation }, { default: wasm }] = await Promise.all([
    import('pptx-wasm'), import('pptx-wasm/wasm?url'),
  ])
  const deck = await Presentation.open(bytes, { wasm })
  try {
    if (!deck.slideCount) throw new Error('The presentation has no slides.')
    const { width, height } = deck.slideSize
    if (!width || !height) throw new Error('The presentation has an invalid slide size.')
    const pdf = await PDFDocument.create()
    for (let i = 0; i < deck.slideCount; i++) {
      const canvas = document.createElement('canvas')
      let notify: (() => void) | undefined
      const ready = new Promise<void>(resolve => { notify = resolve })
      const unsubscribe = deck.onAssetsReady(() => notify?.())
      try {
        const options = { width: 1280, height: Math.round(1280 * height / width), dpr: 1 }
        let result = await deck.render(i, canvas, options)
        if (!result.complete) {
          let timeout = 0
          try {
            await Promise.race([
              ready,
              new Promise<never>((_, reject) => {
                timeout = window.setTimeout(() => reject(new Error('Timed out loading slide images.')), 30000)
              }),
            ])
          } finally {
            window.clearTimeout(timeout)
          }
          result = await deck.render(i, canvas, options)
          if (!result.complete) throw new Error('Could not load all slide images.')
        }
        await addCanvas(pdf, canvas, width, height)
      } finally {
        unsubscribe()
      }
    }
    return pdf.save()
  } finally {
    deck.destroy()
  }
}

function wrapCell(ctx: CanvasRenderingContext2D, value: string, width: number) {
  const lines: string[] = []
  for (const paragraph of value.split(/\r?\n/)) {
    let line = ''
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line)
        line = ''
      }
      line += char
    }
    lines.push(line)
  }
  return lines
}

async function convertWorkbook(bytes: ArrayBuffer) {
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  const sheets = await readXlsxFile(bytes)
  if (!sheets.length) throw new Error('The workbook has no sheets.')
  const pdf = await PDFDocument.create()
  const canvas = document.createElement('canvas')
  canvas.width = 1320
  canvas.height = 1020
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create a spreadsheet canvas.')
  const columnWidth = 180
  const lineHeight = 24
  const columnsPerPage = 7
  for (const sheet of sheets) {
    const columnCount = sheet.data.reduce((max, row) => Math.max(max, row.length), 1)
    for (let column = 0; column < columnCount; column += columnsPerPage) {
      let y = 0
      function startPage() {
        if (!ctx) throw new Error('Could not create a spreadsheet canvas.')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = '#000000'
        ctx.font = 'bold 24px sans-serif'
        ctx.fillText(sheet.sheet, 30, 45, 1260)
        ctx.font = '18px sans-serif'
        y = 65
      }
      startPage()
      for (const row of sheet.data) {
        const cells = Array.from({ length: Math.min(columnsPerPage, columnCount - column) }, (_, index) => {
          const value = row[column + index]
          return wrapCell(ctx, value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? ''), columnWidth - 12)
        })
        const lineCount = Math.max(1, ...cells.map(cell => cell.length))
        let line = 0
        while (line < lineCount) {
          const available = Math.floor((canvas.height - 30 - y - 10) / lineHeight)
          if (available < 1) {
            await addCanvas(pdf, canvas, 792, 612)
            startPage()
            continue
          }
          const count = Math.min(available, lineCount - line)
          const rowHeight = count * lineHeight + 10
          cells.forEach((cell, index) => {
            const x = 30 + index * columnWidth
            ctx.strokeStyle = '#bdbdbd'
            ctx.strokeRect(x, y, columnWidth, rowHeight)
            ctx.fillStyle = '#000000'
            for (let n = 0; n < count; n++) {
              ctx.fillText(cell[line + n] ?? '', x + 6, y + 22 + n * lineHeight)
            }
          })
          y += rowHeight
          line += count
        }
      }
      await addCanvas(pdf, canvas, 792, 612)
    }
  }
  return pdf.save()
}

export async function toPdf(file: File): Promise<ArrayBuffer> {
  const bytes = await file.arrayBuffer()
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return bytes
  const converted = name.endsWith('.png') ? await convertImage(bytes, true)
    : /\.jpe?g$/.test(name) ? await convertImage(bytes, false)
      : name.endsWith('.docx') ? await convertWord(bytes)
        : name.endsWith('.xlsx') ? await convertWorkbook(bytes)
          : name.endsWith('.pptx') ? await convertSlides(bytes)
            : null
  if (!converted) throw new Error('Unsupported file type.')
  return Uint8Array.from(converted).buffer
}
