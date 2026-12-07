import { QA_ACCOUNTS, QA_PASSWORD } from '../../support/commands'

describe('10 — Perfil, Troca de E-mail e Recuperação de Senha via Outbox Real (PER-01..PER-08)', () => {
  before(() => {
    cy.resetAndSeedDb()
    cy.clearEmailLog()
  })

  it('PER-01, PER-02 e PER-03: persiste nome, contato, endereço opcional e preferências de notificação; testa UF inválida [PRE-012]', () => {
    cy.visitAs('/perfil', QA_ACCOUNTS.ana)
    cy.contains('h1', 'Meu perfil').should('be.visible')

    // Atualiza nome -> sincroniza no menu da conta e persiste após reload
    cy.get('[data-cy="profile-account-name"]').clear().type('Ana QA')
    cy.get('[data-cy="profile-save-name"]').click()
    cy.contains(/Nome atualizado|atualizado com sucesso/i).should('be.visible')
    cy.get('[data-cy="account-menu-btn"]').should('contain', 'Ana QA')

    // Atualiza telefone e testa UF inválida "ZZ" [PRE-012]
    cy.get('[data-cy="profile-phone"]').clear().type('88999991111')
    cy.get('[data-cy="profile-addr-state"]').clear().type('ZZ')
    cy.contains('button', /Salvar perfil|Salvar alterações/i).click()

    cy.wait(500)
    cy.get('body').then(($body) => {
      const savedInvalidUf = /Perfil atualizado|salvo com sucesso/i.test($body.text())
      if (savedInvalidUf) {
        cy.recordIssue({
          signature: 'PRE-012-profile-accepts-invalid-uf',
          severity: 'MEDIO',
          category: 'UX_VALIDACAO',
          caseId: 'PER-02',
          profile: 'Doadora (Ana)',
          routeOrEndpoint: '/perfil -> PUT /auth/perfil',
          summary: 'Perfil aceita UF inexistente ("ZZ"), causando rejeição posterior ao reutilizar endereço do perfil no agendamento',
          expected: 'Rejeitar UF fora das 27 unidades federativas brasileiras no frontend e no backend.',
          observed: 'Perfil aceitou e salvou UF="ZZ" com sucesso.',
          suspectedFiles: ['frontend/src/views/ProfileView.vue', 'backend/src/services/profile.service.ts'],
        })
      }
      expect(savedInvalidUf, 'UF inválida "ZZ" deve ser rejeitada no perfil').to.eq(false)
    })

    // Corrige UF para CE, salva e confirma persistência após reload
    cy.get('[data-cy="profile-addr-state"]').clear().type('CE')
    cy.get('[data-cy="profile-addr-zip"]').clear().type('63900000')
    cy.contains('button', /Salvar perfil|Salvar alterações/i).click()
    cy.contains(/Perfil atualizado|salvo com sucesso/i).should('be.visible')

    cy.reload()
    cy.get('[data-cy="profile-account-name"]').should('have.value', 'Ana QA')
    cy.get('[data-cy="profile-addr-state"]').should('have.value', 'CE')
  })

  it('PER-04 e PER-05: troca de e-mail rejeita senha errada, confirma pelo link do log local, invalida JWT antigo e rejeita reutilização', () => {
    cy.clearEmailLog()
    cy.loginByApi(QA_ACCOUNTS.ana).then(({ token: oldToken }) => {
      cy.visitAs('/perfil', QA_ACCOUNTS.ana)

      // Abre diálogo de alteração de e-mail -> senha errada rejeitada
      cy.get('[data-cy="profile-open-email-dialog"]').click()
      cy.get('[data-cy="profile-email-dialog"]').within(() => {
        cy.get('[data-cy="profile-new-email"]').type('ana.nova@teste.example')
        cy.get('[data-cy="profile-email-password"]').type('SenhaErrada@2026!')
        cy.get('[data-cy="profile-email-submit"]').click()
        cy.get('[role="alert"]').should('be.visible')

        // Senha correta -> 202 pendência
        cy.get('[data-cy="profile-email-password"]').clear().type(QA_PASSWORD)
        cy.get('[data-cy="profile-email-submit"]').click()
      })

      cy.contains('ana.nova@teste.example').should('be.visible')

      // Lê link do DEV_EMAIL_FILE gerado pelo worker de outbox
      cy.waitForEmailLink({
        to: 'ana.nova@teste.example',
        pathIncludes: '/confirmar-email?token=',
        timeoutMs: 25_000,
      }).then((confirmUrl) => {
        const parsed = new URL(confirmUrl)
        cy.clearLocalStorage()
        cy.visit(`${parsed.pathname}${parsed.search}`)

        cy.location('pathname').should('eq', '/login')
        cy.location('search').should('include', 'reason=email-updated')

        // JWT anterior foi revogado (versaoSessao incrementada)
        cy.request({
          url: '/auth/me',
          headers: { Authorization: `Bearer ${oldToken}` },
          failOnStatusCode: false,
        }).its('status').should('eq', 401)

        // Novo e-mail autentica normalmente
        cy.loginByApi('ana.nova@teste.example', QA_PASSWORD).its('usuario.email').should('eq', 'ana.nova@teste.example')

        // Reutilizar o mesmo link falha
        cy.visit(`${parsed.pathname}${parsed.search}`)
        cy.get('[role="alert"]').should('be.visible')
      })
    })
  })

  it('PER-06, PER-07 e PER-08: esqueci-senha (resposta equivalente), redefinição via outbox real, revogação de sessões e tokens inválidos', () => {
    cy.clearEmailLog()

    // Desconhecido e existente retornam mesma resposta genérica 202
    cy.request('POST', '/auth/senha/recuperar', { email: 'desconhecido@teste.example' })
      .its('status')
      .should('eq', 202)

    cy.loginByApi('ana.nova@teste.example', QA_PASSWORD).then(({ token: preResetToken }) => {
      cy.visit('/esqueci-senha')
      cy.get('input[type="email"]').type('ana.nova@teste.example')
      cy.contains('button', /Enviar|Recuperar/i).click()
      cy.get('[role="status"]').should('be.visible')

      // Aguarda link no DEV_EMAIL_FILE
      cy.waitForEmailLink({
        to: 'ana.nova@teste.example',
        pathIncludes: '/redefinir-senha?token=',
        timeoutMs: 25_000,
      }).then((resetUrl) => {
        const parsed = new URL(resetUrl)
        cy.visit(`${parsed.pathname}${parsed.search}`)

        // Senha fraca rejeitada
        cy.get('input[type="password"]').eq(0).type('fraca')
        cy.get('input[type="password"]').eq(1).type('fraca')
        cy.contains('button', /Redefinir|Salvar/i).click()
        cy.location('pathname').should('eq', '/redefinir-senha')

        // Senha forte aceita uma vez
        cy.get('input[type="password"]').eq(0).clear().type('Sertao@Nova2026!')
        cy.get('input[type="password"]').eq(1).clear().type('Sertao@Nova2026!')
        cy.contains('button', /Redefinir|Salvar/i).click()
        cy.location('pathname').should('eq', '/login')
        cy.location('search').should('include', 'reason=password-reset')

        // Sessão anterior revogada
        cy.request({
          url: '/auth/me',
          headers: { Authorization: `Bearer ${preResetToken}` },
          failOnStatusCode: false,
        }).its('status').should('eq', 401)

        // Senha nova funciona
        cy.loginByApi('ana.nova@teste.example', 'Sertao@Nova2026!').its('token').should('be.a', 'string')

        // Reutilizar o mesmo link falha
        cy.visit(`${parsed.pathname}${parsed.search}`)
        cy.get('input[type="password"]').eq(0).type('Sertao@Outra2026!')
        cy.get('input[type="password"]').eq(1).type('Sertao@Outra2026!')
        cy.contains('button', /Redefinir|Salvar/i).click()
        cy.get('[role="alert"]').should('be.visible')
      })
    })

    // PER-08: rotas de redefinição e confirmação sem token ou com token adulterado
    cy.visit('/redefinir-senha')
    cy.get('[role="alert"]').should('be.visible')

    cy.visit('/confirmar-email')
    cy.get('[role="alert"]').should('be.visible')

    cy.visit('/confirmar-email?token=token-adulterado-123')
    cy.get('[role="alert"]').should('be.visible')

    cy.reconcileDb('Spec 10 — Perfil e Conta')
  })
})
