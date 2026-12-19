import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { File } from 'node:buffer'
import { createServer } from 'vite'
import { PDFDocument } from 'pdf-lib'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==', 'base64')
const jpg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDi6KKK+ZP3E//Z', 'base64')

let server
let toPdf
let isSupportedFile
before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  ;({ toPdf, isSupportedFile } = await server.ssrLoadModule('/src/utils/convertToPdf.ts'))
})
after(async () => { await server.close() })

test('converts PNG and JPEG files to correctly sized PDF pages', async () => {
  for (const [name, bytes] of [['image.PNG', png], ['image.jpeg', jpg]]) {
    const pdf = await PDFDocument.load(await toPdf(new File([bytes], name)))
    assert.equal(pdf.getPageCount(), 1)
    assert.deepEqual(pdf.getPage(0).getSize(), { width: 2.25, height: 1.5 })
  }
})

test('keeps PDF bytes unchanged and rejects unsupported or corrupt images', async () => {
  const pdf = await PDFDocument.create()
  pdf.addPage()
  const bytes = await pdf.save()
  assert.deepEqual(new Uint8Array(await toPdf(new File([bytes], 'file.pdf'))), bytes)
  assert.equal(isSupportedFile(new File([], 'legacy.doc')), false)
  assert.equal(isSupportedFile(new File([], 'slides.PPTX')), true)
  await assert.rejects(toPdf(new File(['not a PNG'], 'broken.png')))
})
