import { describe, expect, it } from 'vitest'
import {
  buildUsersCsv,
  formatActivitySummary,
  formatAuditDetails,
  formatPhone,
  formatUserInitials,
} from '../src/views/admin-users'
import type { AdminUser, AdminUserAuditEvent } from '../src/types/admin-user'

describe('admin-users helpers', () => {
  it('computes user initials cleanly', () => {
    expect(formatUserInitials('Maria Clara Souza')).toBe('MS')
    expect(formatUserInitials('Gildean')).toBe('GI')
    expect(formatUserInitials('   ')).toBe('?')
  })

  it('formats 10-digit and 11-digit Brazilian phone numbers', () => {
    expect(formatPhone('88999990000')).toBe('(88) 99999-0000')
    expect(formatPhone('8834121234')).toBe('(88) 3412-1234')
    expect(formatPhone(null)).toBe('Não informado')
  })

  it('summarizes operational user activity counts', () => {
    expect(formatActivitySummary({ campaigns: 0, donations: 0, inventoryMovements: 0 })).toBe('Sem atividade registrada')
    expect(formatActivitySummary({ campaigns: 1, donations: 2, inventoryMovements: 5 })).toBe('2 doações · 5 mov. estoque · 1 campanha')
  })

  it('formats audit event details into human-readable PT-BR copy', () => {
    const roleEvent: AdminUserAuditEvent = {
      id: '1',
      action: 'PAPEL_ALTERADO',
      reason: 'Coordenação',
      details: { papelAnterior: 'DOADOR', papelNovo: 'VOLUNTARIO' },
      createdAt: '2026-12-06T12:00:00.000Z',
      administrator: { id: 'a', name: 'Admin', email: 'admin@test.com' },
      targetUser: { id: 'u', name: 'Ana', email: 'ana@test.com' },
    }
    expect(formatAuditDetails(roleEvent)).toBe('Doador → Voluntário')
  })

  it('builds CSV with UTF-8 BOM and protects against spreadsheet formula injection', () => {
    const users: AdminUser[] = [
      {
        id: '1',
        name: '=HYPERLINK("https://evil.example","Clique")',
        email: 'ana@example.test',
        phone: '88999990000',
        role: 'DOADOR',
        active: true,
        createdAt: '2026-12-06T12:00:00.000Z',
        deactivatedAt: null,
        hasPendingEmail: false,
        hasPendingPasswordReset: false,
        counts: { campaigns: 0, donations: 4, inventoryMovements: 0 },
      },
    ]

    const csv = buildUsersCsv(users)
    expect(csv.startsWith('\uFEFFNome;E-mail;')).toBe(true)
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.example"",""Clique"")"`)
    expect(csv).toContain(';Doador;Ativa;')
  })
})
