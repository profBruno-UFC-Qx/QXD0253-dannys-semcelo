import { QA_ACCOUNTS } from '../../support/commands'

describe('08 — Matriz Completa de RBAC, Rotas Privadas e IDOR (SEG-01, SEG-02, API-01, API-02)', () => {
  let cestaId = ''
  let anaScheduleId = ''
  let arrozId = ''

  before(() => {
    cy.resetAndSeedDb()
    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      cestaId = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Cesta do Sertão',
      )!.id
    })
    cy.loginByApi(QA_ACCOUNTS.ana).then(({ token }) => {
      cy.request({
        url: '/api/agendamentos?status=PENDENTE&limit=5',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        anaScheduleId = res.body.agendamentos[0].id
      })
    })
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: '/api/itens?page=1&limit=50',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        arrozId = (res.body.itens as Array<{ id: string; nome: string }>).find(
          (i) => i.nome === 'Arroz [QA]',
        )!.id
      })
    })
  })

  it('SEG-01 (UI): bloqueia rotas privadas para visitante, Doador, Voluntário e Administrador conforme matriz', () => {
    // Anônimo -> /login em todas as privadas
    cy.clearLocalStorage()
    for (const route of ['/perfil', '/historico', '/estoque', '/agendamentos', '/admin', '/admin/usuarios']) {
      cy.visit(route)
      cy.location('pathname').should('eq', '/login')
    }

    // Doador -> 403 em estoque, agendamentos, admin e usuários
    for (const route of ['/estoque', '/agendamentos', '/admin/agendamentos', '/admin', '/admin/usuarios']) {
      cy.visitAs(route, QA_ACCOUNTS.ana)
      cy.location('pathname').should('eq', '/403')
    }

    // Voluntário -> 403 em admin, usuários, histórico e agendar
    for (const route of ['/admin', '/admin/usuarios', '/historico', `/campanhas/${cestaId}/agendar`]) {
      cy.visitAs(route, QA_ACCOUNTS.volunteer)
      cy.location('pathname').should('eq', '/403')
    }

    // Administrador -> 403 em histórico e agendar como doador
    for (const route of ['/historico', `/campanhas/${cestaId}/agendar`]) {
      cy.visitAs(route, QA_ACCOUNTS.admin)
      cy.location('pathname').should('eq', '/403')
    }
  })

  it('API-01: valida 401 sem Bearer e 403 com papel incorreto em todas as rotas privadas (incluindo /relatorio e /admin/usuarios)', () => {
    const adminOnlyEndpoints: Array<{ method: Cypress.HttpMethod; url: string }> = [
      { method: 'GET', url: '/api/admin/campanhas' },
      { method: 'GET', url: '/api/admin/itens' },
      { method: 'GET', url: '/api/admin/categorias' },
      { method: 'GET', url: '/api/admin/usuarios' },
      { method: 'GET', url: '/api/admin/usuarios/auditoria' },
    ]
    const staffOnlyEndpoints: Array<{ method: Cypress.HttpMethod; url: string }> = [
      { method: 'GET', url: '/api/itens' },
      { method: 'GET', url: '/api/agendamentos/campanhas' },
      { method: 'GET', url: '/api/agendamentos/relatorio' },
    ]
    const authAnyEndpoints = ['/auth/me', '/auth/perfil', '/auth/conta', '/api/agendamentos']

    // Sem Bearer -> 401
    for (const url of authAnyEndpoints) {
      cy.request({ url, failOnStatusCode: false }).its('status').should('eq', 401)
    }
    for (const ep of [...adminOnlyEndpoints, ...staffOnlyEndpoints]) {
      cy.request({ method: ep.method, url: ep.url, failOnStatusCode: false })
        .its('status')
        .should('eq', 401)
    }

    // Doador -> 403 em rotas admin e staff
    cy.loginByApi(QA_ACCOUNTS.ana).then(({ token }) => {
      for (const ep of [...adminOnlyEndpoints, ...staffOnlyEndpoints]) {
        cy.request({
          method: ep.method,
          url: ep.url,
          headers: { Authorization: `Bearer ${token}` },
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 403)
      }
      cy.request({
        method: 'POST',
        url: `/api/itens/${arrozId}/movimentacao`,
        headers: { Authorization: `Bearer ${token}` },
        body: { tipo: 'ENTRADA', quantidade: '1', ocorridaEm: '2026-12-06' },
        failOnStatusCode: false,
      }).its('status').should('eq', 403)
    })

    // Voluntário -> 403 em rotas exclusivamente admin e rotas exclusivamente doador
    cy.loginByApi(QA_ACCOUNTS.volunteer).then(({ token }) => {
      for (const ep of adminOnlyEndpoints) {
        cy.request({
          method: ep.method,
          url: ep.url,
          headers: { Authorization: `Bearer ${token}` },
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 403)
      }
      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}` },
        body: { campanhaId: cestaId },
        failOnStatusCode: false,
      }).its('status').should('eq', 403)
    })

    // Administrador -> 403 em rotas exclusivamente doador
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}` },
        body: { campanhaId: cestaId },
        failOnStatusCode: false,
      }).its('status').should('eq', 403)
    })
  })

  it('API-02 (IDOR): Bruno não pode editar nem cancelar agendamento pertencente à Ana', () => {
    cy.loginByApi(QA_ACCOUNTS.bruno).then(({ token }) => {
      cy.request({
        method: 'PATCH',
        url: `/api/agendamentos/${anaScheduleId}`,
        headers: { Authorization: `Bearer ${token}` },
        body: { observacoes: 'Tentativa IDOR Bruno' },
        failOnStatusCode: false,
      }).its('status').should('eq', 403)

      cy.request({
        method: 'DELETE',
        url: `/api/agendamentos/${anaScheduleId}`,
        headers: { Authorization: `Bearer ${token}` },
        failOnStatusCode: false,
      }).its('status').should('eq', 403)
    })

    // Confirma que agendamento da Ana permanece PENDENTE sem modificação
    cy.loginByApi(QA_ACCOUNTS.ana).then(({ token }) => {
      cy.request({
        url: '/api/agendamentos?status=PENDENTE&limit=50',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const record = (res.body.agendamentos as Array<{ id: string; status: string; observacoes: string }>).find(
          (a) => a.id === anaScheduleId,
        )
        expect(record).to.exist
        expect(record!.status).to.eq('PENDENTE')
        expect(record!.observacoes).to.not.include('IDOR')
      })
    })
  })
})
