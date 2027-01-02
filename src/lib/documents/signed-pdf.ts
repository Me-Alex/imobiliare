import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import {
  EIDAS_SES_CONSENT_TEXT,
  HQS_LETTERHEAD_DEFAULTS,
  type InteractiveDocumentTemplate,
  renderCanonicalDocumentText,
} from './interactive-templates'

export interface PdfSignatureRecord {
  signerRole: string
  signerName: string
  signerEmail: string
  signerPlace: string
  signatureMethod: 'DRAWN' | 'TYPED'
  signatureDataUrl?: string | null
  signatureTypedText?: string | null
  signedAt: string
  ipAddress: string
  userAgent: string
  documentSha256: string
}

export interface SignedPdfInput {
  documentNumber: string
  title: string
  status: string
  template: InteractiveDocumentTemplate
  fieldValues: Record<string, string>
  contentSha256: string
  lockedAt?: string | null
  signatures: PdfSignatureRecord[]
  fonts?: { regular: Uint8Array; bold: Uint8Array } | null
}

const A4_WIDTH = 595.28
const A4_HEIGHT = 841.89
const MARGIN_X = 52
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2
const BRAND_TEAL = rgb(0.08, 0.36, 0.32)
const INK_DARK = rgb(0.11, 0.14, 0.18)
const INK_MUTED = rgb(0.42, 0.46, 0.52)
const SIGNATURE_INK = rgb(0.06, 0.17, 0.38)
const RULE_GRAY = rgb(0.84, 0.87, 0.9)
const BOX_BG = rgb(0.97, 0.98, 0.99)

function sanitizeForWinAnsi(text: string): string {
  return text
    .replace(/[ăâ]/g, 'a')
    .replace(/[ĂÂ]/g, 'A')
    .replace(/[î]/g, 'i')
    .replace(/[Î]/g, 'I')
    .replace(/[șş]/g, 's')
    .replace(/[ȘŞ]/g, 'S')
    .replace(/[țţ]/g, 't')
    .replace(/[ȚŢ]/g, 'T')
    .replace(/[„”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, '')
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (!text.trim()) return ['']
  const lines: string[] = []
  let current = ''
  for (const word of text.trim().split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function decodePngDataUrl(dataUrl: string): Uint8Array | null {
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/)
  if (!match) return null
  try {
    const binary = atob(match[1])
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
}

function drawLetterhead(
  page: PDFPage,
  regular: PDFFont,
  bold: PDFFont,
  documentNumber: string,
  safe: (s: string) => string,
): number {
  page.drawRectangle({ x: 0, y: A4_HEIGHT - 14, width: A4_WIDTH, height: 14, color: BRAND_TEAL })
  page.drawText(safe(HQS_LETTERHEAD_DEFAULTS.companyName), {
    x: MARGIN_X,
    y: A4_HEIGHT - 44,
    size: 13,
    font: bold,
    color: BRAND_TEAL,
  })
  page.drawText(
    safe(`CUI: ${HQS_LETTERHEAD_DEFAULTS.cui}  |  Reg. Com.: ${HQS_LETTERHEAD_DEFAULTS.tradeRegistry}`),
    { x: MARGIN_X, y: A4_HEIGHT - 59, size: 8.5, font: regular, color: INK_MUTED },
  )
  page.drawText(
    safe(`${HQS_LETTERHEAD_DEFAULTS.registeredOffice}  |  ${HQS_LETTERHEAD_DEFAULTS.email}  |  ${HQS_LETTERHEAD_DEFAULTS.website}`),
    { x: MARGIN_X, y: A4_HEIGHT - 73, size: 8, font: regular, color: INK_MUTED },
  )
  const refText = safe(`Nr. ${documentNumber}`)
  const refWidth = bold.widthOfTextAtSize(refText, 9.5)
  page.drawText(refText, {
    x: A4_WIDTH - MARGIN_X - refWidth,
    y: A4_HEIGHT - 44,
    size: 9.5,
    font: bold,
    color: INK_DARK,
  })
  const badge = safe('Document electronic auditat (eIDAS SES)')
  const badgeWidth = regular.widthOfTextAtSize(badge, 8)
  page.drawText(badge, {
    x: A4_WIDTH - MARGIN_X - badgeWidth,
    y: A4_HEIGHT - 58,
    size: 8,
    font: regular,
    color: INK_MUTED,
  })
  page.drawLine({
    start: { x: MARGIN_X, y: A4_HEIGHT - 82 },
    end: { x: A4_WIDTH - MARGIN_X, y: A4_HEIGHT - 82 },
    thickness: 1,
    color: RULE_GRAY,
  })
  return A4_HEIGHT - 106
}

export async function generateSignedDocumentPdf(input: SignedPdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(input.title)
  pdf.setAuthor('HQS Imobiliare')
  pdf.setSubject(`Document ${input.documentNumber} — SHA-256: ${input.contentSha256}`)
  pdf.setCreationDate(new Date())

  let regular: PDFFont
  let bold: PDFFont
  let useUnicode = false

  if (input.fonts?.regular && input.fonts?.bold) {
    const fontkit = await import('@pdf-lib/fontkit')
    pdf.registerFontkit(fontkit.default)
    regular = await pdf.embedFont(input.fonts.regular, { subset: true })
    bold = await pdf.embedFont(input.fonts.bold, { subset: true })
    useUnicode = true
  } else {
    regular = await pdf.embedFont(StandardFonts.Helvetica)
    bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  }

  const safe = (s: string) => (useUnicode ? s : sanitizeForWinAnsi(s))

  let page = pdf.addPage([A4_WIDTH, A4_HEIGHT])
  let y = drawLetterhead(page, regular, bold, input.documentNumber, safe)

  const ensureSpace = (needed: number) => {
    if (y - needed < 64) {
      page = pdf.addPage([A4_WIDTH, A4_HEIGHT])
      y = drawLetterhead(page, regular, bold, input.documentNumber, safe)
    }
  }

  // Document Title
  for (const line of wrapText(safe(input.title), bold, 14, CONTENT_WIDTH)) {
    const w = bold.widthOfTextAtSize(line, 14)
    page.drawText(line, { x: (A4_WIDTH - w) / 2, y, size: 14, font: bold, color: INK_DARK })
    y -= 20
  }
  y -= 8

  // Render canonical legal body
  const canonical = renderCanonicalDocumentText(input.template, input.documentNumber, input.fieldValues)
  const bodyLines = canonical.split('\n').slice(6) // skip plain-text header already drawn in letterhead + title

  for (const rawLine of bodyLines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      y -= 8
      continue
    }
    const isArticleHeading = /^Art\.\s*\d+\./.test(trimmed)
    const font = isArticleHeading ? bold : regular
    const size = isArticleHeading ? 10.5 : 9.8
    const lineHeight = isArticleHeading ? 16 : 14.5
    const wrapped = wrapText(safe(trimmed), font, size, CONTENT_WIDTH)
    ensureSpace(wrapped.length * lineHeight + 6)
    for (const l of wrapped) {
      page.drawText(l, { x: MARGIN_X, y, size, font, color: isArticleHeading ? BRAND_TEAL : INK_DARK })
      y -= lineHeight
    }
    if (isArticleHeading) y -= 2
  }

  // Signature Boxes on document
  ensureSpace(150)
  y -= 14
  page.drawLine({ start: { x: MARGIN_X, y }, end: { x: A4_WIDTH - MARGIN_X, y }, thickness: 0.75, color: RULE_GRAY })
  y -= 20
  page.drawText(safe('SEMNĂTURI ELECTRONICE ALE PĂRȚILOR'), {
    x: MARGIN_X,
    y,
    size: 10,
    font: bold,
    color: BRAND_TEAL,
  })
  y -= 16

  const colWidth = (CONTENT_WIDTH - 16) / 2
  for (let i = 0; i < input.template.parties.length; i += 2) {
    ensureSpace(118)
    const pair = input.template.parties.slice(i, i + 2)
    for (let c = 0; c < pair.length; c++) {
      const party = pair[c]
      const x = MARGIN_X + c * (colWidth + 16)
      const sig = input.signatures.find((s) => s.signerRole === party.role)

      page.drawRectangle({
        x,
        y: y - 96,
        width: colWidth,
        height: 96,
        color: BOX_BG,
        borderColor: RULE_GRAY,
        borderWidth: 0.8,
      })

      page.drawText(safe(party.label.toUpperCase()), {
        x: x + 10,
        y: y - 16,
        size: 8.5,
        font: bold,
        color: INK_MUTED,
      })

      if (sig) {
        if (sig.signatureMethod === 'DRAWN' && sig.signatureDataUrl) {
          const pngBytes = decodePngDataUrl(sig.signatureDataUrl)
          if (pngBytes) {
            try {
              const img = await pdf.embedPng(pngBytes)
              const dims = img.scaleToFit(colWidth - 24, 38)
              page.drawImage(img, { x: x + 12, y: y - 60, width: dims.width, height: dims.height })
            } catch {
              page.drawText(safe(sig.signerName), { x: x + 12, y: y - 48, size: 13, font: bold, color: SIGNATURE_INK })
            }
          }
        } else {
          page.drawText(safe(sig.signatureTypedText || sig.signerName), {
            x: x + 12,
            y: y - 48,
            size: 13,
            font: bold,
            color: SIGNATURE_INK,
          })
        }
        page.drawText(safe(`${sig.signerName} (${sig.signerPlace})`), {
          x: x + 10,
          y: y - 74,
          size: 8.5,
          font: bold,
          color: INK_DARK,
        })
        page.drawText(safe(`Semnat: ${sig.signedAt.replace('T', ' ').slice(0, 19)} UTC`), {
          x: x + 10,
          y: y - 87,
          size: 7.5,
          font: regular,
          color: INK_MUTED,
        })
      } else {
        page.drawText(safe('În așteptarea semnăturii'), {
          x: x + 12,
          y: y - 52,
          size: 9,
          font: regular,
          color: INK_MUTED,
        })
      }
    }
    y -= 110
  }

  // Dedicated Final Audit Trail Page (eIDAS SES)
  const auditPage = pdf.addPage([A4_WIDTH, A4_HEIGHT])
  let ay = drawLetterhead(auditPage, regular, bold, input.documentNumber, safe)

  auditPage.drawText(safe('CERTIFICAT DE AUDIT ȘI SEMNĂTURĂ ELECTRONICĂ SIMPLĂ (eIDAS SES)'), {
    x: MARGIN_X,
    y: ay,
    size: 12,
    font: bold,
    color: BRAND_TEAL,
  })
  ay -= 22

  const metaRows: Array<[string, string]> = [
    ['Număr document', input.documentNumber],
    ['Titlu document', input.title],
    ['Status', input.status],
    ['Blocare document (UTC)', input.lockedAt || 'N/A'],
    ['Amprentă SHA-256 (integritate)', input.contentSha256],
    ['Tip semnătură', 'Semnătură electronică simplă (SES) — Regulamentul (UE) nr. 910/2014 (eIDAS). Nu constituie semnătură calificată (QES).'],
  ]

  for (const [label, val] of metaRows) {
    auditPage.drawText(safe(`${label}:`), { x: MARGIN_X, y: ay, size: 8.8, font: bold, color: INK_DARK })
    const wrappedVal = wrapText(safe(val), regular, 8.8, CONTENT_WIDTH - 150)
    for (let idx = 0; idx < wrappedVal.length; idx++) {
      auditPage.drawText(wrappedVal[idx], { x: MARGIN_X + 148, y: ay - idx * 12, size: 8.8, font: regular, color: INK_DARK })
    }
    ay -= Math.max(16, wrappedVal.length * 12 + 4)
  }

  ay -= 12
  auditPage.drawLine({ start: { x: MARGIN_X, y: ay }, end: { x: A4_WIDTH - MARGIN_X, y: ay }, thickness: 0.75, color: RULE_GRAY })
  ay -= 18
  auditPage.drawText(safe('JURNAL SEMNATARI'), { x: MARGIN_X, y: ay, size: 10, font: bold, color: BRAND_TEAL })
  ay -= 16

  for (const sig of input.signatures) {
    auditPage.drawRectangle({
      x: MARGIN_X,
      y: ay - 88,
      width: CONTENT_WIDTH,
      height: 88,
      color: BOX_BG,
      borderColor: RULE_GRAY,
      borderWidth: 0.75,
    })
    const methodLabel = sig.signatureMethod === 'DRAWN' ? 'Semnătură olografă digitală (desenată)' : 'Semnătură tipărită'
    const lines = [
      `Semnatar: ${sig.signerName}  |  Rol: ${sig.signerRole}  |  E-mail: ${sig.signerEmail}`,
      `Data/Ora (UTC): ${sig.signedAt}  |  Localitate: ${sig.signerPlace}`,
      `Metodă: ${methodLabel}  |  IP: ${sig.ipAddress}`,
      `User-Agent: ${sig.userAgent.slice(0, 95)}`,
      `Hash semnat (SHA-256): ${sig.documentSha256}`,
    ]
    let ly = ay - 16
    for (const line of lines) {
      auditPage.drawText(safe(line), { x: MARGIN_X + 10, y: ly, size: 8, font: regular, color: INK_DARK })
      ly -= 15
    }
    ay -= 100
  }

  ay -= 8
  auditPage.drawText(safe('DECLARAȚIE DE CONSIMȚĂMÂNT'), { x: MARGIN_X, y: ay, size: 9, font: bold, color: INK_MUTED })
  ay -= 14
  for (const line of wrapText(safe(EIDAS_SES_CONSENT_TEXT), regular, 8, CONTENT_WIDTH)) {
    auditPage.drawText(line, { x: MARGIN_X, y: ay, size: 8, font: regular, color: INK_MUTED })
    ay -= 11.5
  }

  // Page numbers on all pages
  const totalPages = pdf.getPageCount()
  for (let i = 0; i < totalPages; i++) {
    const p = pdf.getPage(i)
    const footer = safe(`HQS Imobiliare • ${input.documentNumber} • Pagina ${i + 1} din ${totalPages}`)
    const fw = regular.widthOfTextAtSize(footer, 8)
    p.drawText(footer, { x: (A4_WIDTH - fw) / 2, y: 28, size: 8, font: regular, color: INK_MUTED })
  }

  return pdf.save()
}
