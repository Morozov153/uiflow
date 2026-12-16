export interface PdfJpegPageInput {
  jpeg: Buffer
  cssWidth: number
  cssHeight: number
}

/**
 * Parses actual pixel width & height from JPEG SOF0/SOF1/SOF2 markers.
 * Falls back to provided dimensions if markers cannot be found.
 */
export function readJpegDimensions(
  jpeg: Buffer,
  fallbackWidth = 1,
  fallbackHeight = 1,
): { width: number; height: number } {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    return { width: Math.max(1, Math.round(fallbackWidth)), height: Math.max(1, Math.round(fallbackHeight)) }
  }

  let offset = 2
  while (offset + 4 < jpeg.length) {
    if (jpeg[offset] !== 0xff) {
      offset += 1
      continue
    }
    while (offset < jpeg.length && jpeg[offset] === 0xff) {
      offset += 1
    }
    if (offset >= jpeg.length) break
    const marker = jpeg[offset]
    offset += 1

    // Standalone markers without length
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue
    }
    if (offset + 2 > jpeg.length) break
    const segLen = jpeg.readUInt16BE(offset)
    if (segLen < 2 || offset + segLen > jpeg.length) break

    // SOF0 (0xC0), SOF1 (0xC1), SOF2 (0xC2), SOF3 (0xC3)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
      if (offset + 7 <= jpeg.length) {
        const height = jpeg.readUInt16BE(offset + 3)
        const width = jpeg.readUInt16BE(offset + 5)
        if (width > 0 && height > 0) {
          return { width, height }
        }
      }
      break
    }
    offset += segLen
  }

  return {
    width: Math.max(1, Math.round(fallbackWidth)),
    height: Math.max(1, Math.round(fallbackHeight)),
  }
}

function fmtPt(px: number): string {
  // 1 CSS px = 72 / 96 = 0.75 PDF points
  const pt = Math.max(1, px * 0.75)
  return Number(pt.toFixed(2)).toString()
}

/**
 * Builds a valid multi-page PDF 1.4 buffer where each page matches the exact
 * CSS dimensions of its mockup screen and embeds the JPEG stream directly via DCTDecode.
 */
export function buildPdfFromJpegPages(pages: PdfJpegPageInput[]): Buffer {
  if (pages.length === 0) {
    throw new Error('Cannot build PDF with zero pages')
  }

  const chunks: Buffer[] = []
  let byteOffset = 0
  const offsets: number[] = [0] // index 0 unused (free object)

  const pushBuf = (buf: Buffer) => {
    chunks.push(buf)
    byteOffset += buf.length
  }

  const pushStr = (str: string) => {
    pushBuf(Buffer.from(str, 'ascii'))
  }

  // Header + binary comment (recommended by PDF spec)
  pushBuf(Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  const pageIds = pages.map((_, idx) => 3 + idx * 3)

  // Object 1: Catalog
  offsets[1] = byteOffset
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')

  // Object 2: Pages tree
  offsets[2] = byteOffset
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  )

  // Per-page objects: Page, Image XObject, Content stream
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i]
    const pageObjId = 3 + i * 3
    const imgObjId = pageObjId + 1
    const contentObjId = pageObjId + 2

    const ptW = fmtPt(page.cssWidth)
    const ptH = fmtPt(page.cssHeight)
    const { width: imgW, height: imgH } = readJpegDimensions(page.jpeg, page.cssWidth, page.cssHeight)

    offsets[pageObjId] = byteOffset
    pushStr(
      `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
        `/Resources << /XObject << /Im1 ${imgObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>\n` +
        `endobj\n`,
    )

    offsets[imgObjId] = byteOffset
    pushStr(
      `${imgObjId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\n` +
        `stream\n`,
    )
    pushBuf(page.jpeg)
    pushStr('\nendstream\nendobj\n')

    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im1 Do\nQ\n`
    offsets[contentObjId] = byteOffset
    pushStr(
      `${contentObjId} 0 obj\n` +
        `<< /Length ${Buffer.byteLength(contentStream, 'ascii')} >>\n` +
        `stream\n${contentStream}endstream\nendobj\n`,
    )
  }

  const totalObjects = 2 + pages.length * 3
  const xrefOffset = byteOffset
  let xref = `xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`
  for (let id = 1; id <= totalObjects; id += 1) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  }
  pushStr(xref)
  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  )

  return Buffer.concat(chunks)
}
