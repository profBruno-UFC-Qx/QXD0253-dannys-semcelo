import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AdminUserApiError,
  getAdminUserDetail,
  inviteAdminUser,
  listAdminUserAudit,
  listAdminUsers,
  revokeAdminUserSessions,
  triggerAdminUserPasswordReset,
  updateAdminUserData,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../src/services/admin-user-api'

const sampleApiUser = {
  id: '00000000-0000-4000-8000-000000000001',
  nome: 'Maria Voluntária',
  email: 'maria@example.test',
  telefone: '88999990000',
  papel: 'VOLUNTARIO',
  ativo: true,
  criadoEm: '2026-12-01T12:00:00.000Z',
  desativadoEm: null,
  verificacaoEmailPendente: false,
  redefinicaoSenhaPendente: true,
  contagens: {
    campanhas: 0,
    doacoes: 3,
    movimentacoesEstoque: 7,
  },
}

const sampleApiAuditEvent = {
  id: '00000000-0000-4000-8000-000000000099',
  acao: 'PAPEL_ALTERADO',
  motivo: 'Apoio operacional',
  detalhes: { papelAnterior: 'DOADOR', papelNovo: 'VOLUNTARIO' },
  criadoEm: '2026-12-06T12:00:00.000Z',
  administrador: { id: 'admin-1', nome: 'Admin', email: 'admin@example.test' },
  usuarioAlvo: { id: sampleApiUser.id, nome: sampleApiUser.nome, email: sampleApiUser.email },
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('admin-user-api', () => {
  it('builds query parameters and parses paginated users with KPI summary', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      usuarios: [sampleApiUser],
      resumo: {
        total: 10,
        ativos: 9,
        desativados: 1,
        porPapel: { ADMINISTRADOR: 2, VOLUNTARIO: 3, DOADOR: 4 },
      },
      pagina: 2,
      limite: 10,
      total: 10,
      totalPaginas: 1,
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await listAdminUsers('token-123', {
      search: 'maria',
      role: 'VOLUNTARIO',
      status: 'ATIVOS',
      sortBy: 'nome',
      sortDirection: 'asc',
      page: 2,
      limit: 10,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/usuarios?busca=maria&papel=VOLUNTARIO&status=ATIVOS&ordenarPor=nome&direcao=asc&page=2&limit=10',
      expect.objectContaining({ headers: { Authorization: 'Bearer token-123' } }),
    )
    expect(result.users[0]?.name).toBe('Maria Voluntária')
    expect(result.users[0]?.counts.inventoryMovements).toBe(7)
    expect(result.summary.byRole.ADMINISTRADOR).toBe(2)
  })

  it('parses user detail including address and recent audit trail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      usuario: {
        ...sampleApiUser,
        notificacoesAtivas: true,
        preferenciasNotificacao: ['CAMPANHAS'],
        emailPendente: null,
        endereco: {
          logradouro: 'Rua Central',
          numero: '100',
          complemento: null,
          bairro: 'Centro',
          cidade: 'Quixadá',
          uf: 'CE',
          cep: '63900000',
          pontoReferencia: null,
        },
        auditoriaRecente: [sampleApiAuditEvent],
      },
    }), { status: 200 })))

    const detail = await getAdminUserDetail('token-123', sampleApiUser.id)
    expect(detail.address?.city).toBe('Quixadá')
    expect(detail.recentAudit[0]?.action).toBe('PAPEL_ALTERADO')
  })

  it('sends invite, role change, status change, data update, session revoke and password reset payloads', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ mensagem: 'Convite criado.', usuario: sampleApiUser }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ mensagem: 'Papel atualizado.', usuario: sampleApiUser }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ mensagem: 'Conta desativada.', usuario: { ...sampleApiUser, ativo: false } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ mensagem: 'Dados atualizados.', usuario: sampleApiUser }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ mensagem: 'Sessões encerradas.', usuario: sampleApiUser }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ mensagem: 'Link enviado.' }), { status: 202 }))
    vi.stubGlobal('fetch', fetchMock)

    const invited = await inviteAdminUser('token-123', {
      name: 'Maria Voluntária',
      email: 'maria@example.test',
      phone: '88999990000',
      role: 'VOLUNTARIO',
      reason: 'Nova voluntária',
    })
    expect(invited.message).toBe('Convite criado.')

    const roleUpdated = await updateAdminUserRole('token-123', sampleApiUser.id, {
      role: 'ADMINISTRADOR',
      currentPassword: 'AdminPassword@1',
      reason: 'Coordenação',
    })
    expect(roleUpdated.message).toBe('Papel atualizado.')

    const statusUpdated = await updateAdminUserStatus('token-123', sampleApiUser.id, {
      active: false,
      reason: 'Afastamento',
    })
    expect(statusUpdated.user.active).toBe(false)

    const dataUpdated = await updateAdminUserData('token-123', sampleApiUser.id, {
      name: 'Maria Voluntária',
      phone: '88999990000',
    })
    expect(dataUpdated.message).toBe('Dados atualizados.')

    const revoked = await revokeAdminUserSessions('token-123', sampleApiUser.id, 'Troca de aparelho')
    expect(revoked.message).toBe('Sessões encerradas.')

    const resetMsg = await triggerAdminUserPasswordReset('token-123', sampleApiUser.id)
    expect(resetMsg).toBe('Link enviado.')
  })

  it('preserves API error status and domain error code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      erro: 'A senha atual do administrador está incorreta.',
      codigo: 'REAUTENTICACAO_INVALIDA',
    }), { status: 422 })))

    await expect(
      updateAdminUserRole('token-123', sampleApiUser.id, { role: 'ADMINISTRADOR', currentPassword: 'wrong' }),
    ).rejects.toMatchObject({
      name: 'AdminUserApiError',
      status: 422,
      code: 'REAUTENTICACAO_INVALIDA',
    })
  })

  it('parses paginated audit log events and rejects malformed payloads', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        eventos: [sampleApiAuditEvent],
        pagina: 1,
        limite: 20,
        total: 1,
        totalPaginas: 1,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ eventos: [{ id: 'bad' }] }), { status: 200 })))

    const audit = await listAdminUserAudit('token-123', { action: 'PAPEL_ALTERADO' })
    expect(audit.events).toHaveLength(1)

    await expect(listAdminUserAudit('token-123')).rejects.toThrow('Resposta inválida da auditoria de usuários.')
    expect(new AdminUserApiError('Falha', 409, 'ULTIMO_ADMINISTRADOR').code).toBe('ULTIMO_ADMINISTRADOR')
  })
})
