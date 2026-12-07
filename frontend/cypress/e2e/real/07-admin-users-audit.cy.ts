import { QA_ACCOUNTS, QA_PASSWORD } from '../../support/commands'

describe('07 — Gestão de Usuários, Convites, Sessões e Auditoria (/admin/usuarios)', () => {
  before(() => {
    cy.resetAndSeedDb()
    cy.clearEmailLog()
  })

  it('BUG-CHECK [PRE-010]: verifica consistência entre contador do chip Doadores e linhas listadas com status TODOS', () => {
    cy.visitAs('/admin/usuarios', QA_ACCOUNTS.admin)
    cy.contains('h1', 'Usuários e Controle de Acesso').should('be.visible')
    cy.get('tbody tr').should('have.length.greaterThan', 0)

    // No seed: 3 doadores ativos (+ 1 desativado); clicar no chip Doadores filtra ativos para bater com o contador
    cy.contains('button', /Doadores \(\d+\)/)
      .invoke('text')
      .then((chipText) => {
        const chipMatch = /\((\d+)\)/.exec(chipText)
        const chipCount = Number(chipMatch?.[1] ?? '-1')
        cy.intercept('GET', '/api/admin/usuarios?*papel=DOADOR*').as('filterDonors')
        cy.contains('button', /Doadores \(\d+\)/).click()
        cy.wait('@filterDonors')
        cy.get('tbody tr').then(($rows) => {
          const listedCount = $rows.length
          if (chipCount !== listedCount) {
            cy.recordIssue({
              signature: 'PRE-010-admin-users-role-chip-mismatch',
              severity: 'MEDIO',
              category: 'UX_VALIDACAO',
              caseId: 'ADM-USR-01',
              profile: 'Administrador',
              routeOrEndpoint: '/admin/usuarios -> GET /api/admin/usuarios',
              summary: 'Chip de papel "Doadores" exibe apenas ativos, mas ao clicar lista ativos + desativados (contagem diverge da tabela)',
              expected: 'Contagem do chip deve corresponder aos registros exibidos ao selecioná-lo (ou indicar explicitamente "ativos" e filtrar ativos).',
              observed: `Chip exibiu (${chipCount}), mas a tabela listou ${listedCount} linhas com status TODOS.`,
              suspectedFiles: ['frontend/src/views/AdminUsersView.vue', 'backend/src/repositories/admin-user.repository.ts'],
            })
          }
          expect(chipCount, 'Contagem do chip Doadores deve bater com registros listados').to.eq(listedCount)
        })
      })
  })

  it('convida novo voluntário, lê link ?convite=1 no DEV_EMAIL_FILE, ativa conta e realiza login', () => {
    cy.clearEmailLog()
    cy.visitAs('/admin/usuarios', QA_ACCOUNTS.admin)

    cy.get('[data-cy="users-invite-btn"]').click()
    cy.get('.q-dialog').should('be.visible').within(() => {
      cy.contains('label', 'Nome completo').find('input').type('Voluntário Convidado E2E')
      cy.contains('label', 'E-mail').find('input').type('convidado.vol@teste.example')
      cy.contains('label', 'Telefone').find('input').type('88988887777')
      cy.contains('button', /Enviar convite/i).click()
    })

    cy.contains(/Convite|enviado/i).should('be.visible')
    cy.get('[data-cy="user-row-convidado.vol@teste.example"]')
      .should('be.visible')
      .and('contain', 'Ativação / senha pendente')

    // Aguarda worker de email_outbox (5s) gravar o link de convite
    cy.waitForEmailLink({
      to: 'convidado.vol@teste.example',
      pathIncludes: '/redefinir-senha?token=',
      timeoutMs: 25_000,
    }).then((inviteUrl) => {
      expect(inviteUrl).to.include('convite=1')
      const parsed = new URL(inviteUrl)
      cy.clearLocalStorage()
      cy.visit(`${parsed.pathname}${parsed.search}`)

      cy.contains(/Ativar conta/i).should('be.visible')
      cy.get('input[type="password"]').eq(0).type('Convite@Forte2026!')
      cy.get('input[type="password"]').eq(1).type('Convite@Forte2026!')
      cy.contains('button', /Ativar conta|salvar senha/i).click()

      cy.location('pathname').should('eq', '/login')

      // Confirma que a conta ativada consegue autenticar como VOLUNTARIO
      cy.loginByApi('convidado.vol@teste.example', 'Convite@Forte2026!').then((res) => {
        expect(res.usuario.papel).to.eq('VOLUNTARIO')
      })
    })
  })

  it('valida convite de ADMINISTRADOR (422 REAUTENTICACAO_INVALIDA), troca de papel com revogação de JWT, último admin e cooldown de reset', () => {
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token: adminToken }) => {
      // Convite de ADMINISTRADOR sem senhaAtual -> 422 REAUTENTICACAO_INVALIDA
      cy.request({
        method: 'POST',
        url: '/api/admin/usuarios',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          nome: 'Segundo Admin E2E',
          email: 'admin2@teste.example',
          papel: 'ADMINISTRADOR',
          senhaAtual: 'SenhaErrada@2026!',
        },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(422)
        expect(res.body.codigo).to.eq('REAUTENTICACAO_INVALIDA')
      })

      // Convite de ADMINISTRADOR com senha correta -> 201
      cy.request({
        method: 'POST',
        url: '/api/admin/usuarios',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          nome: 'Segundo Admin E2E',
          email: 'admin2@teste.example',
          papel: 'ADMINISTRADOR',
          senhaAtual: QA_PASSWORD,
          motivo: 'Backup administrativo QA',
        },
      }).then((res) => {
        expect(res.status).to.eq(201)
        const secondAdminId = res.body.usuario.id as string

        // Disparo imediato de redefinição de senha no recém-convidado -> cooldown 5 min (409 REDEFINICAO_EM_ESPERA)
        cy.request({
          method: 'POST',
          url: `/api/admin/usuarios/${secondAdminId}/redefinir-senha`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { motivo: 'Teste cooldown' },
          failOnStatusCode: false,
        }).then((resetRes) => {
          expect(resetRes.status).to.eq(409)
          expect(resetRes.body.codigo).to.eq('REDEFINICAO_EM_ESPERA')
        })

        // Rebaixa segundo admin para VOLUNTARIO -> OK (ainda resta admin principal)
        cy.request({
          method: 'PATCH',
          url: `/api/admin/usuarios/${secondAdminId}/papel`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { papel: 'VOLUNTARIO', motivo: 'Teste último admin' },
        }).its('status').should('eq', 200)
      })

      // Verifica revogação imediata do JWT do Bruno ao alterar papel e revogar sessões
      cy.loginByApi(QA_ACCOUNTS.bruno).then(({ token: brunoToken, usuario: brunoUser }) => {
        cy.request({
          method: 'GET',
          url: '/auth/me',
          headers: { Authorization: `Bearer ${brunoToken}` },
        }).its('status').should('eq', 200)

        // Revoga sessões do Bruno
        cy.request({
          method: 'POST',
          url: `/api/admin/usuarios/${brunoUser.id}/revogar-sessoes`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { motivo: 'Revogação QA' },
        }).its('status').should('eq', 200)

        // Token anterior do Bruno agora falha com 401
        cy.request({
          method: 'GET',
          url: '/auth/me',
          headers: { Authorization: `Bearer ${brunoToken}` },
          failOnStatusCode: false,
        }).its('status').should('eq', 401)

        // Desativa Bruno e confirma bloqueio de login; depois reativa
        cy.request({
          method: 'PATCH',
          url: `/api/admin/usuarios/${brunoUser.id}/status`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { ativo: false, motivo: 'Desativação temporária QA' },
        }).its('status').should('eq', 200)

        cy.request({
          method: 'POST',
          url: '/auth/login',
          body: { email: QA_ACCOUNTS.bruno, senha: QA_PASSWORD },
          failOnStatusCode: false,
        }).its('status').should('eq', 401)

        cy.request({
          method: 'PATCH',
          url: `/api/admin/usuarios/${brunoUser.id}/status`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { ativo: true, motivo: 'Reativação QA' },
        }).its('status').should('eq', 200)
      })

      // Auto-alteração e auto-desativação proibidas (409)
      cy.request({
        url: '/auth/me',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).then((meRes) => {
        const adminId = meRes.body.usuario.id as string
        cy.request({
          method: 'PATCH',
          url: `/api/admin/usuarios/${adminId}/papel`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { papel: 'VOLUNTARIO' },
          failOnStatusCode: false,
        }).then((r) => {
          expect(r.status).to.eq(409)
          expect(r.body.codigo).to.eq('AUTO_ALTERACAO_NAO_PERMITIDA')
        })

        cy.request({
          method: 'PATCH',
          url: `/api/admin/usuarios/${adminId}/status`,
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { ativo: false },
          failOnStatusCode: false,
        }).then((r) => {
          expect(r.status).to.eq(409)
          expect(r.body.codigo).to.eq('AUTO_DESATIVACAO_NAO_PERMITIDA')
        })
      })
    })
  })

  it('BUG-CHECK [PRE-013]: revogar sessões de usuário convidado não deve deixar badge de convite pendente apontando para link já invalidado', () => {
    cy.clearEmailLog()
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token: adminToken }) => {
      cy.request({
        method: 'POST',
        url: '/api/admin/usuarios',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          nome: 'Convidado Revogado E2E',
          email: 'convidado.revogado@teste.example',
          papel: 'VOLUNTARIO',
        },
      }).then((inviteRes) => {
        const invitedId = inviteRes.body.usuario.id as string

        cy.waitForEmailLink({
          to: 'convidado.revogado@teste.example',
          pathIncludes: '/redefinir-senha?token=',
          timeoutMs: 25_000,
        }).then((link) => {
          const tokenParam = new URL(link).searchParams.get('token')!

          // Admin revoga sessões antes do convidado ativar
          cy.request({
            method: 'POST',
            url: `/api/admin/usuarios/${invitedId}/revogar-sessoes`,
            headers: { Authorization: `Bearer ${adminToken}` },
          }).its('status').should('eq', 200)

          // Confere detalhe: se redefinicaoSenhaPendente ainda é true, mas o token falha -> inconsistência!
          cy.request({
            url: `/api/admin/usuarios/${invitedId}`,
            headers: { Authorization: `Bearer ${adminToken}` },
          }).then((detailRes) => {
            const pendingFlag = Boolean(detailRes.body.usuario.redefinicaoSenhaPendente)
            cy.request({
              method: 'POST',
              url: '/auth/senha/redefinir',
              body: { token: tokenParam, novaSenha: 'Nova@Senha2026!' },
              failOnStatusCode: false,
            }).then((completeRes) => {
              const inconsistent = pendingFlag && completeRes.status !== 204
              if (inconsistent) {
                cy.recordIssue({
                  signature: 'PRE-013-stale-invite-badge-after-revoke',
                  severity: 'MEDIO',
                  category: 'BUG_FUNCIONAL',
                  caseId: 'ADM-USR-05',
                  profile: 'Administrador',
                  routeOrEndpoint: 'POST /api/admin/usuarios/:id/revogar-sessoes -> GET /api/admin/usuarios/:id',
                  summary: 'Revogar sessões ou alterar papel de usuário convidado invalida o link de convite mas mantém redefinicaoSenhaPendente=true na UI',
                  expected: 'Ao incrementar versaoSessao, limpar redefinicaoSenhaPendente (ou reemitir/ocultar flag quando versaoSessao divergir).',
                  observed: `redefinicaoSenhaPendente=${pendingFlag}, mas POST /auth/senha/redefinir retornou HTTP ${completeRes.status}.`,
                  suspectedFiles: ['backend/src/repositories/admin-user.repository.ts', 'backend/src/repositories/password-reset.repository.ts'],
                })
              }
              expect(inconsistent, 'Badge de convite pendente não pode ficar true para token já invalidado').to.eq(false)
            })
          })
        })
      })
    })
  })

  it('valida aba Auditoria de Acesso, modal de detalhes, modal Permissões e reconciliação SQL', () => {
    cy.visitAs('/admin/usuarios', QA_ACCOUNTS.admin)

    // Abre modal de permissões
    cy.contains('button', 'Permissões').click()
    cy.contains(/Matriz de permissões por papel/i).should('be.visible')
    cy.contains('button', 'Entendi').click()

    // Abre detalhe de Bruno
    cy.get('button[aria-label="Ver detalhes de Bruno Doador"]').click()
    cy.contains('Bruno Doador').should('be.visible')
    cy.contains('button', 'Fechar').click()

    // Alterna para aba Auditoria de Acesso e valida registros gerados
    cy.get('[data-cy="users-tab-audit"]').click()
    cy.contains(/Convite|Desativação|Reativação|Sessões/i).should('be.visible')

    cy.reconcileDb('Spec 07 — Gestão de Usuários e Auditoria').then((res) => {
      expect(res.userAuditCount, 'Auditoria de usuários deve registrar todas as operações').to.be.greaterThan(0)
    })
  })
})
