import type { CreatedSchedule } from '../types/schedule'
import { formatCampaignDate } from './campaign-format'

export type ReceiptKind = 'donation' | 'schedule'

export type ReceiptPdfOptions = {
  kind: ReceiptKind
  donorName?: string | null
  donorEmail?: string | null
  donorPhone?: string | null
  issuedAt?: Date
}

type Rgb = readonly [number, number, number]

const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const MARGIN_X = 48
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2

const COLORS = {
  primary: [0, 40 / 255, 142 / 255] as Rgb,
  secondary: [157 / 255, 67 / 255, 0] as Rgb,
  text: [18 / 255, 28 / 255, 42 / 255] as Rgb,
  muted: [68 / 255, 70 / 255, 83 / 255] as Rgb,
  outline: [117 / 255, 118 / 255, 132 / 255] as Rgb,
  border: [196 / 255, 197 / 255, 213 / 255] as Rgb,
  headerBg: [222 / 255, 233 / 255, 252 / 255] as Rgb,
  boxBg: [239 / 255, 244 / 255, 255 / 255] as Rgb,
  codeBg: [230 / 255, 238 / 255, 255 / 255] as Rgb,
  badgePendingBg: [255 / 255, 219 / 255, 202 / 255] as Rgb,
  white: [1, 1, 1] as Rgb,
}

const WIN_ANSI_EXTRA: Record<number, number> = {
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2026: 0x85, // …
}

function encodeWinAnsi(input: string): string {
  let out = ''
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 32
    let byte = 0x20
    if (code >= 0x20 && code <= 0x7e) {
      byte = code
    } else if (code >= 0xa0 && code <= 0xff) {
      byte = code
    } else if (WIN_ANSI_EXTRA[code] !== undefined) {
      byte = WIN_ANSI_EXTRA[code]
    }
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) {
      out += `\\${String.fromCharCode(byte)}`
    } else if (byte < 0x20 || byte > 0x7e) {
      out += `\\${byte.toString(8).padStart(3, '0')}`
    } else {
      out += String.fromCharCode(byte)
    }
  }
  return out
}

function wrapText(text: string, maxChars: number): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []
  const words = normalized.split(' ')
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars))
        }
      }
      continue
    }
    if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`
    } else {
      lines.push(current)
      if (word.length <= maxChars) {
        current = word
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars)
          if (i + maxChars >= word.length) current = chunk
          else lines.push(chunk)
        }
      }
    }
  }
  if (current) lines.push(current)
  return lines
}

function formatQty(value: string): string {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return value
  return parsed.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}

function formatShift(shift: CreatedSchedule['shift']): string {
  if (shift === 'MANHA') return 'Manhã (08h às 12h)'
  if (shift === 'TARDE') return 'Tarde (13h às 17h)'
  return 'A definir'
}

function formatZip(zipCode: string): string {
  const digits = zipCode.replace(/\D/g, '')
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : zipCode
}

function formatIssuedAt(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Fortaleza',
  }).format(date)
}

function rgbFill(c: Rgb): string {
  return `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} rg`
}

function rgbStroke(c: Rgb): string {
  return `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} RG`
}

export function createReceiptFilename(schedule: CreatedSchedule, kind: ReceiptKind): string {
  const shortId = schedule.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase() || 'registro'
  return kind === 'donation'
    ? `comprovante-doacao-${shortId}.pdf`
    : `comprovante-agendamento-${shortId}.pdf`
}

export function buildReceiptPdfBytes(
  schedule: CreatedSchedule,
  options: ReceiptPdfOptions,
): Uint8Array {
  const commands: string[] = []
  const isDonation = options.kind === 'donation'

  const drawRect = (x: number, yTop: number, w: number, h: number, fill?: Rgb, stroke?: Rgb) => {
    const yBottom = PAGE_HEIGHT - yTop - h
    commands.push('q')
    if (fill) commands.push(rgbFill(fill))
    if (stroke) {
      commands.push(rgbStroke(stroke))
      commands.push('0.8 w')
    }
    commands.push(`${x.toFixed(1)} ${yBottom.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`)
    if (fill && stroke) commands.push('B')
    else if (fill) commands.push('f')
    else if (stroke) commands.push('S')
    commands.push('Q')
  }

  const drawText = (
    text: string,
    x: number,
    yTop: number,
    size: number,
    font: 'F1' | 'F2' | 'F3',
    color: Rgb,
  ) => {
    const yPdf = PAGE_HEIGHT - yTop - size * 0.8
    commands.push('BT')
    commands.push(rgbFill(color))
    commands.push(`/${font} ${size} Tf`)
    commands.push(`1 0 0 1 ${x.toFixed(1)} ${yPdf.toFixed(1)} Tm`)
    commands.push(`(${encodeWinAnsi(text)}) Tj`)
    commands.push('ET')
  }

  const drawDashedLine = (yTop: number) => {
    const yPdf = PAGE_HEIGHT - yTop
    commands.push('q')
    commands.push(rgbStroke(COLORS.border))
    commands.push('1 w [4 4] 0 d')
    commands.push(`${MARGIN_X} ${yPdf.toFixed(1)} m ${(PAGE_WIDTH - MARGIN_X).toFixed(1)} ${yPdf.toFixed(1)} l S`)
    commands.push('Q')
  }

  // Header band
  drawRect(0, 0, PAGE_WIDTH, 118, COLORS.headerBg)
  drawText(
    isDonation ? 'Comprovante de Doação' : 'Comprovante de Agendamento',
    MARGIN_X,
    34,
    22,
    'F2',
    COLORS.primary,
  )
  drawText(
    'Emitido pelo sistema Doação Central - Conecta Sertão',
    MARGIN_X,
    66,
    11,
    'F1',
    COLORS.muted,
  )

  const badgeText = isDonation ? 'RECEBIDO / CONCLUÍDO' : 'AGUARDANDO CONFIRMAÇÃO'
  const badgeW = isDonation ? 148 : 168
  drawRect(
    PAGE_WIDTH - MARGIN_X - badgeW,
    36,
    badgeW,
    26,
    isDonation ? COLORS.white : COLORS.badgePendingBg,
    isDonation ? COLORS.primary : COLORS.secondary,
  )
  drawText(
    badgeText,
    PAGE_WIDTH - MARGIN_X - badgeW + 10,
    44,
    9,
    'F2',
    isDonation ? COLORS.primary : COLORS.secondary,
  )

  let cursorY = 142

  // Donor block
  const donorName = options.donorName || schedule.donor?.name || 'Doador Conecta Sertão'
  const donorEmail = options.donorEmail || schedule.donor?.email || ''
  const donorPhone = options.donorPhone || schedule.donor?.phone || ''

  drawText('DOADOR', MARGIN_X, cursorY, 9, 'F2', COLORS.outline)
  cursorY += 16
  drawText(donorName, MARGIN_X, cursorY, 15, 'F2', COLORS.text)
  cursorY += 20
  const contactParts = [donorEmail, donorPhone].filter(Boolean)
  if (contactParts.length > 0) {
    drawText(contactParts.join(' · '), MARGIN_X, cursorY, 10.5, 'F1', COLORS.muted)
    cursorY += 18
  }

  cursorY += 8
  drawDashedLine(cursorY)
  cursorY += 20

  // Date/Shift and Status 2-col row
  const col2X = MARGIN_X + CONTENT_WIDTH / 2 + 12
  const displayDate = formatCampaignDate(schedule.collectionDate ?? schedule.createdAt.slice(0, 10))
  drawText('DATA DA COLETA', MARGIN_X, cursorY, 9, 'F2', COLORS.outline)
  drawText('STATUS', col2X, cursorY, 9, 'F2', COLORS.outline)
  cursorY += 16
  drawText(`${displayDate} · ${formatShift(schedule.shift)}`, MARGIN_X, cursorY, 11, 'F2', COLORS.text)
  drawText(
    isDonation ? 'Concluído (Recebido pela ONG)' : 'Pendente (Aguardando confirmação)',
    col2X,
    cursorY,
    11,
    'F2',
    isDonation ? COLORS.primary : COLORS.secondary,
  )
  cursorY += 30

  // Campaign block
  drawText('CAMPANHA DESTINO', MARGIN_X, cursorY, 9, 'F2', COLORS.outline)
  cursorY += 16
  const campaignLines = wrapText(schedule.campaign?.title ?? 'Doação vinculada à campanha', 78)
  for (const line of campaignLines) {
    drawText(line, MARGIN_X, cursorY, 12.5, 'F2', COLORS.text)
    cursorY += 17
  }
  cursorY += 10

  // Items shaded box
  const itemLines: string[] = []
  for (const item of schedule.items) {
    if (isDonation) {
      const received = formatQty(item.receivedQuantity)
      const expected = formatQty(item.expectedQuantity)
      const diffNote = item.receivedQuantity !== item.expectedQuantity
        ? ` (previsto: ${expected} ${item.unit})`
        : ''
      const text = `• ${item.name}: ${received} ${item.unit} recebidos${diffNote}`
      itemLines.push(...wrapText(text, 74))
    } else {
      const expected = formatQty(item.expectedQuantity)
      const text = `• ${item.name}: ${expected} ${item.unit}`
      itemLines.push(...wrapText(text, 74))
    }
  }
  if (itemLines.length === 0) itemLines.push('• Nenhum item informado')

  const itemsBoxHeight = 36 + itemLines.length * 16 + 10
  drawRect(MARGIN_X, cursorY, CONTENT_WIDTH, itemsBoxHeight, COLORS.boxBg, COLORS.border)
  drawText(
    isDonation ? 'ITENS DOADOS (CONFERIDOS PELA ONG)' : 'ITENS DECLARADOS',
    MARGIN_X + 14,
    cursorY + 12,
    9,
    'F2',
    COLORS.outline,
  )
  let itemY = cursorY + 30
  for (const line of itemLines) {
    drawText(line, MARGIN_X + 14, itemY, 11, 'F1', COLORS.text)
    itemY += 16
  }
  cursorY += itemsBoxHeight + 18

  // Address block
  if (schedule.address) {
    drawText('ENDEREÇO DE COLETA', MARGIN_X, cursorY, 9, 'F2', COLORS.outline)
    cursorY += 16
    const line1 = `${schedule.address.street}${schedule.address.number ? `, ${schedule.address.number}` : ''}${schedule.address.complement ? ` - ${schedule.address.complement}` : ''}`
    const line2 = `${schedule.address.district}, ${schedule.address.city} - ${schedule.address.state} · CEP: ${formatZip(schedule.address.zipCode)}`
    for (const line of wrapText(line1, 82)) {
      drawText(line, MARGIN_X, cursorY, 10.5, 'F1', COLORS.text)
      cursorY += 15
    }
    for (const line of wrapText(line2, 82)) {
      drawText(line, MARGIN_X, cursorY, 10.5, 'F1', COLORS.muted)
      cursorY += 15
    }
    if (schedule.address.reference) {
      for (const line of wrapText(`Referência: ${schedule.address.reference}`, 82)) {
        drawText(line, MARGIN_X, cursorY, 10, 'F1', COLORS.muted)
        cursorY += 14
      }
    }
    cursorY += 10
  }

  // Notes block
  if (schedule.notes) {
    drawText('OBSERVAÇÕES', MARGIN_X, cursorY, 9, 'F2', COLORS.outline)
    cursorY += 16
    for (const line of wrapText(schedule.notes, 82).slice(0, 6)) {
      drawText(line, MARGIN_X, cursorY, 10.5, 'F1', COLORS.muted)
      cursorY += 15
    }
    cursorY += 10
  }

  // Authenticity block
  const authBoxY = Math.min(Math.max(cursorY + 6, 560), 690)
  drawText('CÓDIGO DE AUTENTICIDADE / PROTOCOLO', MARGIN_X, authBoxY, 9, 'F2', COLORS.outline)
  drawRect(MARGIN_X, authBoxY + 15, CONTENT_WIDTH, 48, COLORS.codeBg, COLORS.border)
  drawText(`Agendamento: ${schedule.id}`, MARGIN_X + 12, authBoxY + 25, 10, 'F3', COLORS.text)
  drawText(`Doação:      ${schedule.donationId}`, MARGIN_X + 12, authBoxY + 42, 10, 'F3', COLORS.muted)

  // Footer
  const issuedAt = options.issuedAt ?? new Date()
  drawDashedLine(778)
  drawText(
    'Instituto Conecta Sertão · Quixadá, Ceará',
    MARGIN_X,
    792,
    9.5,
    'F2',
    COLORS.primary,
  )
  drawText(
    `Emitido em ${formatIssuedAt(issuedAt)}`,
    PAGE_WIDTH - MARGIN_X - 150,
    792,
    9.5,
    'F1',
    COLORS.outline,
  )

  const stream = `${commands.join('\n')}\n`

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n',
    `7 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
  ]

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(pdf.length)
    pdf += obj
  }

  const xrefOffset = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`

  const bytes = new Uint8Array(pdf.length)
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xff
  }
  return bytes
}

export function downloadReceiptPdf(
  schedule: CreatedSchedule,
  options: ReceiptPdfOptions,
): string {
  const bytes = buildReceiptPdfBytes(schedule, options)
  const filename = createReceiptFilename(schedule, options.kind)
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}
