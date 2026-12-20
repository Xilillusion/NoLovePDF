import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import JSZip from 'jszip'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==', 'base64')
let server
let exportPng
let canvases
let failEncoding = false

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  ;({ exportPng } = await server.ssrLoadModule('/src/utils/pdfEngine.ts'))
  globalThis.document = {
    createElement() {
      const canvas = {
        width: 0, height: 0,
        context: {
          fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, drawImage() {},
        },
        getContext() { return this.context },
        toBlob(callback) { callback(failEncoding ? null : new Blob([png], { type: 'image/png' })) },
      }
      canvases.push(canvas)
      return canvas
    },
  }
})
after(async () => { await server.close(); delete globalThis.document })

function source(id) {
  const page = {
    getViewport: ({ scale }) => ({ width: 100 * scale, height: 200 * scale }),
    render: () => ({ promise: Promise.resolve() }),
  }
  return { [id]: { pdfDoc: { getPage: async () => page } } }
}

function newSheet(id, index) {
  return {
    id: `${id}-${index}`, layout: 'single',
    items: [{ sourceFileId: id, sourcePageIndex: index, rotation: 0, scale: 1, crop: { x: 0, y: 0, width: 1, height: 1 } }],
  }
}

test('exports an edited page as a PNG with progress', async () => {
  canvases = []
  const sheet = newSheet('single', 0)
  sheet.items[0].rotation = 90
  sheet.items[0].crop = { x: 0, y: 0, width: 0.5, height: 1 }
  const progress = []
  const result = await exportPng([sheet], source('single'), 1, (done, total) => progress.push([done, total]))
  assert.equal(result.type, 'image/png')
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), png)
  assert.deepEqual([canvases[0].width, canvases[0].height], [400, 100])
  assert.deepEqual(progress, [[1, 1]])
})

test('exports multiple pages in order in a ZIP and reports encoding errors', async () => {
  canvases = []
  const sheets = [newSheet('multiple', 0), newSheet('multiple', 1)]
  const progress = []
  const result = await exportPng(sheets, source('multiple'), 0.5, (done, total) => progress.push([done, total]))
  assert.deepEqual([canvases[0].width, canvases[0].height], [100, 200])
  const zip = await JSZip.loadAsync(await result.arrayBuffer())
  assert.deepEqual(Object.keys(zip.files), ['page-1.png', 'page-2.png'])
  assert.deepEqual(await zip.file('page-2.png').async('nodebuffer'), png)
  assert.deepEqual(progress, [[1, 2], [2, 2]])
  failEncoding = true
  try {
    await assert.rejects(exportPng([sheets[0]], source('multiple'), 0.5, () => {}), { code: 'pngEncodingFailed' })
  } finally { failEncoding = false }
})
