import { QA_ACCOUNTS } from '../../support/commands'
import { formatFortalezaDate } from '../../support/dates'

describe('06 — Gestão de Campanhas, Metas, Concorrência (If-Match) e Ciclo de Vida (Seção 8)', () => {
  let cestaId = ''
  let rascunhoEditavelId = ''
  let rascunhoExcluirId = ''
  let createdCampaignId = ''

  before(() => {
    cy.resetAndSeedDb()

    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: '/api/admin/campanhas?page=1&limit=50',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const list = res.body.campanhas as Array<{ id: string; titulo: string }>
        cestaId = list.find((c) => c.titulo === '[QA] Cesta do Sertão')!.id
        rascunhoEditavelId = list.find((c) => c.titulo === '[QA] Rascunho editável')!.id
        rascunhoExcluirId = list.find((c) => c.titulo === '[QA] Rascunho para excluir')!.id
      })
    })
  })

  it('BUG-CHECK [PRE-009]: busca no painel /admin deve encontrar campanhas mesmo quando estão na página 2', () => {
    cy.visitAs('/admin', QA_ACCOUNTS.admin)
    cy.contains('27 campanhas').should('be.visible')

    // Descobre uma campanha que esteja na página 2 (limit=20)
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: '/api/admin/campanhas?page=2&limit=20',
        headers: { Authorization: `Bearer ${token}` },
      }).then((page2Res) => {
        const page2Campaign = (page2Res.body.campanhas as Array<{ titulo: string }>)[0]!
        expect(page2Campaign, 'Deve existir campanha na página 2').to.exist

        cy.intercept('GET', '/api/admin/campanhas?*busca=*').as('searchCampaign')
        cy.get('[data-cy="admin-campaign-search"]').clear().type(page2Campaign.titulo)
        cy.wait('@searchCampaign').its('response.statusCode').should('eq', 200)
        cy.contains('tbody tr', page2Campaign.titulo).should('be.visible')
      })
    })
  })

  it('cria rascunho validando erros, edita, cancela edição, publica, verifica mural e encerra campanha', () => {
    const today = formatFortalezaDate(0)
    const plus30 = formatFortalezaDate(30)
    const yesterday = formatFortalezaDate(-1)

    cy.visitAs('/admin', QA_ACCOUNTS.admin)
    cy.get('[data-cy="admin-campaign-new"]').click()

    // Validações negativas: fim < início e URL inválida
    cy.get('[data-cy="campaign-title"]').type('Campanha QA E2E')
    cy.get('[data-cy="campaign-starts-at"]').type(today)
    cy.get('[data-cy="campaign-ends-at"]').type(yesterday)
    cy.get('[data-cy="campaign-description"]').type('Descrição E2E da campanha solidária.')
    cy.get('[data-cy="campaign-save-btn"]').click()
    cy.get('[data-cy="admin-campaign-form-error"]').should('be.visible')

    cy.get('[data-cy="campaign-ends-at"]').clear().type(plus30)
    cy.get('[data-cy="campaign-photo-url"]').type('ftp://url-invalida')
    cy.get('[data-cy="campaign-save-btn"]').click()
    cy.get('[data-cy="admin-campaign-form-error"]').should('be.visible')

    // Corrige URL, adiciona meta Arroz 50 e salva rascunho
    cy.get('[data-cy="campaign-photo-url"]').clear().type('https://example.com/capa-qa.jpg')
    cy.contains('button', 'Adicionar Item Necessário').click()
    cy.get('select[aria-label="Item da meta 1"]').select('Arroz [QA]')
    cy.get('input[aria-label="Quantidade meta 1"]').clear().type('50')
    cy.get('[data-cy="campaign-save-btn"]').click()

    cy.contains('Rascunho de campanha criado.').should('be.visible')

    // Rascunho não aparece no mural público
    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const titles = (res.body.campanhas as Array<{ titulo: string }>).map((c) => c.titulo)
      expect(titles).to.not.include('Campanha QA E2E')
    })

    // Localiza a campanha criada e testa cancelar edição (não salva)
    cy.get('button[aria-label="Editar Campanha QA E2E"]').click()
    cy.get('[data-cy="campaign-description"]').clear().type('Texto descartado')
    cy.get('[data-cy="campaign-cancel-btn"]').click()

    // Reabre, confirma que texto descartado não persistiu, edita válido e publica
    cy.get('button[aria-label="Editar Campanha QA E2E"]').click()
    cy.get('[data-cy="campaign-description"]').should('have.value', 'Descrição E2E da campanha solidária.')
    cy.get('[data-cy="campaign-description"]').clear().type('Descrição atualizada e publicada em E2E.')
    cy.get('[data-cy="campaign-publish-btn"]').click()
    cy.contains('Campanha salva e publicada.').should('be.visible')

    // Agora aparece no mural público e aceita detalhe
    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const found = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === 'Campanha QA E2E',
      )
      expect(found, 'Campanha publicada deve aparecer no mural público').to.exist
      createdCampaignId = found!.id
    })

    // Encerra a campanha publicada -> sai do mural e bloqueia edição
    cy.get('button[aria-label="Mais ações para Campanha QA E2E"]').click()
    cy.contains('.q-item', 'Encerrar campanha').click()
    cy.contains('Campanha encerrada.').should('be.visible')
    cy.get('button[aria-label="Editar Campanha QA E2E"]').should('be.disabled')

    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const stillPublic = (res.body.campanhas as Array<{ id: string }>).some(
        (c) => c.id === createdCampaignId,
      )
      expect(stillPublic, 'Campanha encerrada não pode permanecer no mural público').to.eq(false)
    })
  })

  it('valida concorrência otimista (If-Match / EDICAO_CONCORRENTE), bloqueio META_VINCULADA e exclusão vs CAMPANHA_VINCULADA', () => {
    cy.visitAs('/admin', QA_ACCOUNTS.admin)

    // Navega até encontrar [QA] Rascunho editável (aumenta limite para 50 para garantir visibilidade na página 1)
    cy.get('select[aria-label="Campanhas por página"]').select('50')
    cy.get('button[aria-label="Editar [QA] Rascunho editável"]').click()
    cy.get('[data-cy="campaign-title"]').should('have.value', '[QA] Rascunho editável')

    // Simula outra aba atualizando a mesma campanha via API (incrementa versao)
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: `/api/admin/campanhas/${rascunhoEditavelId}`,
        headers: { Authorization: `Bearer ${token}` },
      }).then((getRes) => {
        const version = getRes.body.campanha.versao as number
        cy.request({
          method: 'PATCH',
          url: `/api/admin/campanhas/${rascunhoEditavelId}`,
          headers: {
            Authorization: `Bearer ${token}`,
            'If-Match': `"${version}"`,
          },
          body: { descricao: 'Alteração concorrente da aba B' },
        }).its('status').should('eq', 200)
      })
    })

    // Tenta salvar versão desatualizada na UI -> banner de conflito + preservação de campos
    cy.get('[data-cy="campaign-description"]').clear().type('Alteração da aba A')
    cy.get('[data-cy="campaign-save-btn"]').click()
    cy.get('[data-cy="admin-campaign-conflict-banner"]').should('be.visible')
    cy.get('[data-cy="campaign-description"]').should('have.value', 'Alteração da aba A')

    // Recarregar dados atuais traz a versão da aba B
    cy.get('[data-cy="admin-campaign-reload"]').click()
    cy.get('[data-cy="campaign-description"]').should('have.value', 'Alteração concorrente da aba B')
    cy.get('[data-cy="campaign-cancel-btn"]').click()

    // Tenta remover meta com recebimentos da Cesta do Sertão -> 409 META_VINCULADA
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: `/api/admin/campanhas/${cestaId}`,
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const c = res.body.campanha
        const onlyFirstGoal = [{ itemId: c.metas[0].itemId, quantidadeMeta: c.metas[0].quantidadeMeta }]
        cy.request({
          method: 'PUT',
          url: `/api/admin/campanhas/${cestaId}`,
          headers: { Authorization: `Bearer ${token}`, 'If-Match': `"${c.versao}"` },
          body: {
            titulo: c.titulo,
            descricao: c.descricao,
            fotoUrl: c.fotoUrl,
            inicioEm: c.inicioEm,
            encerraEm: c.encerraEm,
            metas: onlyFirstGoal,
          },
          failOnStatusCode: false,
        }).then((putRes) => {
          expect(putRes.status).to.eq(409)
          expect(putRes.body.codigo).to.eq('META_VINCULADA')
        })
      })
    })

    // Excluir [QA] Rascunho para excluir: cancelar primeiro, confirmar depois
    cy.get('select[aria-label="Campanhas por página"]').select('50')
    cy.get('button[aria-label="Excluir [QA] Rascunho para excluir"]').click()
    cy.get('[data-cy="admin-delete-dialog"]').contains('button', 'Cancelar').click()
    cy.get('[data-cy="admin-delete-dialog"]').should('not.exist')

    cy.get('button[aria-label="Excluir [QA] Rascunho para excluir"]').click()
    cy.get('[data-cy="admin-delete-dialog"]').contains('button', 'Sim, Excluir').click()
    cy.contains('Campanha excluída.').should('be.visible')

    // Tentar excluir Cesta com doações -> 409 CAMPANHA_VINCULADA
    cy.get('button[aria-label="Excluir [QA] Cesta do Sertão"]').click()
    cy.get('[data-cy="admin-delete-dialog"]').contains('button', 'Sim, Excluir').click()
    cy.get('[data-cy="admin-delete-dialog"] [role="alert"]').should('be.visible')
    cy.get('[data-cy="admin-delete-dialog"]').contains('button', 'Cancelar').click()

    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        method: 'GET',
        url: `/api/admin/campanhas/${rascunhoExcluirId}`,
        headers: { Authorization: `Bearer ${token}` },
        failOnStatusCode: false,
      }).its('status').should('eq', 404)
    })

    cy.reconcileDb('Spec 06 — Gestão de Campanhas')
  })

  it('BUG-CHECK [PRE-005]: cadastro inline de item com meta na edição de campanha deve vincular via POST /api/itens como anunciado na UI', () => {
    cy.visitAs('/admin', QA_ACCOUNTS.admin)
    cy.get('select[aria-label="Campanhas por página"]').select('50')
    cy.get('button[aria-label="Editar [QA] Rascunho editável"]').click()

    cy.contains('button', 'Gerenciar catálogo de itens').click()
    cy.get('[data-cy="admin-catalog-dialog"]').should('be.visible').within(() => {
      cy.get('input[aria-label="Nome do item *"]').type('Item Vinculado E2E')
      cy.get('input[aria-label="Unidade de medida *"]').type('unidade')
      cy.contains('label', 'Categoria *').click()
    })
    cy.contains('.q-item', 'Alimentos [QA]').click()
    cy.get('[data-cy="admin-catalog-dialog"]').within(() => {
      cy.get('input[aria-label="Meta na campanha (opcional)"]').type('25')
      cy.contains('button', 'Cadastrar item').click()
    })
    cy.get('[data-cy="admin-catalog-dialog"]').should('not.exist')

    // Cancela edição da campanha — se a UI prometeu "Ao editar, vincula o novo item diretamente à campanha",
    // o item já deveria estar salvo na campanha no backend (via POST /api/itens)
    cy.get('[data-cy="campaign-cancel-btn"]').click()

    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: `/api/admin/campanhas/${rascunhoEditavelId}`,
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const linked = (res.body.campanha.metas as Array<{ itemNome: string }>).some(
          (m) => m.itemNome === 'Item Vinculado E2E',
        )
        if (!linked) {
          cy.recordIssue({
            signature: 'PRE-005-admin-inline-catalog-not-linked',
            severity: 'ALTO',
            category: 'BUG_FUNCIONAL',
            caseId: 'Seção 8 (item 5)',
            profile: 'Administrador',
            routeOrEndpoint: '/admin -> POST /api/itens vs POST /api/admin/itens',
            summary: 'Catálogo inline em /admin anuncia vincular novo item diretamente à campanha, mas nunca chama POST /api/itens (createLinkedCampaignItem)',
            expected: 'Ao informar meta no cadastro inline durante edição, vincular via POST /api/itens com If-Match (ou corrigir a UI/texto).',
            observed: 'Item foi criado apenas no catálogo global e a meta se perdeu ao fechar o editor.',
            suspectedFiles: ['frontend/src/views/AdminView.vue', 'frontend/src/services/campaign-api.ts'],
          })
        }
        expect(linked, 'Item cadastrado com meta durante edição deve ficar vinculado à campanha').to.eq(true)
      })
    })
  })
})
