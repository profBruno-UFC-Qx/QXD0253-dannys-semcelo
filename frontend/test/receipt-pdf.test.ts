import { describe, expect, it } from 'vitest'
import { buildReceiptPdfBytes, createReceiptFilename } from '../src/utils/receipt-pdf'
import type { CreatedSchedule } from '../src/types/schedule'

const sampleSchedule: CreatedSchedule = {
  id: 'a1b2c3d4-1111-4222-8333-444455556666',
  donationId: 'd9e8f7a6-1111-4222-8333-444455556666',
  campaignId: 'c1c2c3c4-1111-4222-8333-444455556666',
  donorId: 'u1u2u3u4-1111-4222-8333-444455556666',
  status: 'CONCLUIDO',
  collectionDate: '2026-12-08',
  shift: 'MANHA',
  notes: 'Tocar interfone 202',
  donor: {
    id: 'u1u2u3u4-1111-4222-8333-444455556666',
    name: 'Ana Doadora',
    email: 'ana@teste.example',
    phone: '88900000000',
  },
  campaign: {
    id: 'c1c2c3c4-1111-4222-8333-444455556666',
    title: 'Cesta do Sertão',
  },
  address: {
    street: 'Rua Epitácio Pessoa',
    number: '123',
    complement: 'Apto 4B',
    district: 'Centro',
    city: 'Quixadá',
    state: 'CE',
    zipCode: '63900000',
    reference: 'Praça José de Barros',
  },
  items: [
    { itemId: 'item-1', name: 'Arroz', unit: 'kg', expectedQuantity: '10', receivedQuantity: '8' },
    { itemId: 'item-2', name: 'Feijão', unit: 'kg', expectedQuantity: '5', receivedQuantity: '5' },
  ],
  createdAt: '2026-12-06T12:00:00.000Z',
}

function bytesToAscii(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => String.fromCharCode(b)).join('')
}

describe('receipt-pdf', () => {
  it('generates clean filenames for donation and schedule receipts', () => {
    expect(createReceiptFilename(sampleSchedule, 'donation')).toBe('comprovante-doacao-a1b2c3d4.pdf')
    expect(createReceiptFilename(sampleSchedule, 'schedule')).toBe('comprovante-agendamento-a1b2c3d4.pdf')
  })

  it('builds a valid PDF 1.4 document with received quantities and authenticity IDs for donations', () => {
    const bytes = buildReceiptPdfBytes(sampleSchedule, {
      kind: 'donation',
      issuedAt: new Date('2026-12-06T15:30:00Z'),
    })
    const raw = bytesToAscii(bytes)
    expect(raw.startsWith('%PDF-1.4\n')).toBe(true)
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(raw).toContain('/Encoding /WinAnsiEncoding')
    expect(raw).toContain('Ana Doadora')
    expect(raw).toContain('Arroz: 8 kg recebidos \\(previsto: 10 kg\\)')
    expect(raw).toContain('Feij\\343o: 5 kg recebidos')
    expect(raw).toContain(`Agendamento: ${sampleSchedule.id}`)
    expect(raw).toContain(`Doa\\347\\343o:      ${sampleSchedule.donationId}`)
  })

  it('uses declared expected quantities for pending schedule receipts', () => {
    const bytes = buildReceiptPdfBytes(
      { ...sampleSchedule, status: 'PENDENTE' },
      { kind: 'schedule', issuedAt: new Date('2026-12-06T15:30:00Z') },
    )
    const raw = bytesToAscii(bytes)
    expect(raw).toContain('Comprovante de Agendamento')
    expect(raw).toContain('Arroz: 10 kg')
    expect(raw).not.toContain('8 kg recebidos')
  })
})
