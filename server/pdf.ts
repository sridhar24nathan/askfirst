import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'
import { deliverables, notIncluded } from '../shared/brief.ts'
import type { Brief, Item } from '../shared/types.ts'

export type PdfInput = { title: string } & Pick<Brief, 'items' | 'questions'>

const SCRIPTS = ['latin', 'tamil', 'devanagari'] as const
type Script = (typeof SCRIPTS)[number]
const file = (name: string) => readFileSync(fileURLToPath(new URL(`./fonts/${name}.ttf`, import.meta.url)))
const fonts = SCRIPTS.flatMap(s => [400, 700].map(w => ({ name: `${s}-${w}`, data: file(`${s}-${w}`) })))

const INK = '#0d2266', SOFT = '#455688', PEN = '#1446d8', LINE = '#c6d3f3'

/** Draws the brief on A4 pages. Nothing is kept on the server. */
export function briefPdf({ title, items, questions }: PdfInput, now = new Date()): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 60, left: 50, right: 50 }, bufferPages: true, info: { Title: title, Creator: 'AskFirst', Producer: 'AskFirst' } })
  const parts: Buffer[] = []
  const done = new Promise<Buffer>((ok, bad) => { doc.on('data', p => parts.push(p)); doc.on('end', () => ok(Buffer.concat(parts))); doc.on('error', bad) })
  for (const f of fonts) doc.registerFont(f.name, f.data)

  // Which script can draw which letter.
  const has = Object.fromEntries(SCRIPTS.map(s => {
    doc.font(`${s}-400`)
    return [s, (doc as unknown as { _font: { font: { hasGlyphForCodePoint(c: number): boolean } } })._font.font]
  })) as Record<Script, { hasGlyphForCodePoint(c: number): boolean }>

  /** Splits text into runs that one font can draw. Emoji are left out. A letter no font has becomes "?". */
  const runs = (text: string) => {
    const out: { script: Script; text: string }[] = []
    for (const raw of text.normalize('NFC').replace(/\u20b9\s*/g, 'Rs. ').replace(/\s+/g, ' ')) {
      const before = out.at(-1)
      const joiner = raw === '\u200c' || raw === '\u200d'
      const script = joiner ? before?.script : SCRIPTS.find(s => has[s].hasGlyphForCodePoint(raw.codePointAt(0)!))
      const char = script ? raw : /\p{L}|\p{N}/u.test(raw) ? '?' : ''
      if (!char) continue
      if (before && before.script === (script ?? 'latin')) before.text += char
      else out.push({ script: script ?? 'latin', text: char })
    }
    return out
  }

  const left = 50, width = doc.page.width - 100, bottom = () => doc.page.height - 60
  /** Writes one paragraph, changing the font where the script changes. */
  const write = (text: string, { size = 11, bold = false, color = INK, x = left, gap = 2 } = {}) => {
    const list = runs(text)
    if (!list.length) return
    doc.fontSize(size).fillColor(color)
    list.forEach((r, n) => {
      doc.font(`${r.script}-${bold ? 700 : 400}`)
      const more = { continued: n < list.length - 1, width: left + width - x, lineGap: 1 }
      if (n) doc.text(r.text, more); else doc.text(r.text, x, doc.y, more)
    })
    doc.y += gap
  }
  const room = (space: number) => { if (doc.y + space > bottom()) doc.addPage() }
  const heading = (name: string, count: number, color: string, dashed = false) => {
    room(80)
    doc.y += 12
    const y = doc.y
    doc.roundedRect(left, y, 14, 14, 4)
    if (dashed) doc.lineWidth(1.2).dash(2.5, { space: 2 }).stroke('#d6336c').undash(); else doc.fill(color)
    doc.y = y - 3
    write(`${name} (${count})`, { size: 14, bold: true, color: PEN, x: left + 22, gap: 5 })
  }
  const detail = (i: Item) => {
    room(54)
    write(`${i.label.trim() ? `${i.label.trim()}: ` : ''}${i.value.trim()}`, { x: left + 22, gap: 0, bold: true })
    if (i.edited) write('Edited by us', { size: 9.5, color: SOFT, x: left + 22, gap: 0 })
    else if (i.quote) write(`Client ${i.from ? 'replied' : 'wrote'}: \u201c${i.quote}\u201d`, { size: 9.5, color: SOFT, x: left + 22, gap: 0 })
    doc.y += 6
  }

  doc.rect(0, 0, doc.page.width, 12).fill(PEN)
  doc.y = 40
  write('Draft brief', { size: 11, color: SOFT, gap: 0 })
  write(title, { size: 24, bold: true, gap: 2 })
  write(`${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}. A draft for review, not an agreement.`, { size: 10, color: SOFT })

  // The same rules as the copied text: an emptied line is not a detail any more.
  const by = (s: Item['status']) => items.filter(i => i.status === s && i.value.trim())
  const open = items.filter(i => i.status === 'missing' || !i.value.trim()).map(i => i.label.trim()).filter(Boolean)
  const todo = deliverables(items), asks = questions.map(q => q.text.trim()).filter(Boolean)
  if (by('confirmed').length) { heading('Confirmed', by('confirmed').length, '#c8f169'); by('confirmed').forEach(detail) }
  if (by('unclear').length) { heading('Unclear', by('unclear').length, '#ffc27a'); by('unclear').forEach(detail) }
  if (open.length) { heading('Missing', open.length, '', true); for (const name of open) { room(24); write(`${name}: to be confirmed`, { x: left + 22, gap: 3 }) } }
  if (todo.length) {
    heading('Deliverables checklist', todo.length, LINE)
    for (const i of todo) {
      room(28)
      const y = doc.y
      doc.roundedRect(left + 22, y + 3, 10, 10, 2).lineWidth(1).stroke(PEN)
      doc.y = y
      write(i.value, { x: left + 40, gap: 4 })
    }
  }
  const refused = notIncluded(items)
  if (refused.length) { heading('Not included', refused.length, SOFT); for (const name of refused) { room(24); write(name, { x: left + 22, gap: 3 }) } }
  if (asks.length) { heading('Questions for the client', asks.length, PEN); asks.forEach((q, n) => { room(36); write(`${n + 1}. ${q}`, { x: left + 22, gap: 4 }) }) }

  const pages = doc.bufferedPageRange().count
  for (let n = 0; n < pages; n++) {
    doc.switchToPage(n)
    doc.page.margins.bottom = 0 // the footer sits inside the margin
    doc.font('latin-400').fontSize(9).fillColor(SOFT).text(`Made with AskFirst. Page ${n + 1} of ${pages}`, left, doc.page.height - 38, { width, align: 'center', lineBreak: false })
  }
  doc.end()
  return done
}
