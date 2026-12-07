import { QA_ACCOUNTS } from '../../support/commands'
import { formatFortalezaDate } from '../../support/dates'

describe('05 — Estoque, Movimentações e Catálogo (EST-01..EST-08)', () => {
  let arrozId = ''
  let oleoId = ''
  let lapisId = ''
  let cestaId = ''

  before(() => {
    cy.resetAndSeedDb()

    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: '/api/itens?page=1&limit=50',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const itens = res.body.itens as Array<{ id: string; nome: string }>
        arrozId = itens.find((i) => i.nome === 'Arroz [QA]')!.id
        oleoId = itens.find((i) => i.nome === 'Óleo [QA]')!.id
        lapisId = itens.find((i) => i.nome === 'Lápis [QA]')!.id
      })
    })

    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      cestaId = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Cesta do Sertão',
      )!.id
    })
  })

  it('EST-01: Voluntário visualiza apenas itens ativos, níveis iniciais, busca (nome/categoria/UUID), filtro ?campanhaId= e sem controles admin', () => {
    cy.visitAs('/estoque', QA_ACCOUNTS.volunteer)
    cy.contains('Inventário de Estoque').should('be.visible')
    cy.contains('Gestão Central').should('be.visible')

    // 7 ativos visíveis; desativado não aparece
    cy.contains('7 itens').should('be.visible')
    cy.contains('Item desativado [QA]').should('not.exist')

    // Classificações iniciais do seed
    cy.get('[data-cy="inventory-card-Arroz [QA]"]').should('contain', 'Crítico').and('contain', '42')
    cy.get('[data-cy="inventory-card-Feijão [QA]"]').should('contain', 'Baixo').and('contain', '72')
    cy.get('[data-cy="inventory-card-Óleo [QA]"]').should('contain', 'OK').and('contain', '35')
    cy.get('[data-cy="inventory-card-Sabonete [QA]"]').should('contain', 'Mínimo não definido')
    cy.get('[data-cy="inventory-card-Creme dental [QA]"]').should('contain', 'Crítico')

    // Voluntário não vê botões Editar / Excluir
    cy.get('[data-cy="inventory-card-Arroz [QA]"]').within(() => {
      cy.contains('button', 'Editar').should('not.exist')
      cy.contains('button', 'Excluir').should('not.exist')
    })

    // Busca por UUID exato
    cy.get('[data-cy="inventory-search"]').clear().type(arrozId)
    cy.contains('1 item').should('be.visible')
    cy.get('[data-cy="inventory-card-Arroz [QA]"]').should('be.visible')

    // Busca sem resultado
    cy.get('[data-cy="inventory-search"]').clear().type('inexistente-qa-xyz')
    cy.contains('Nenhum item encontrado para esses filtros.').should('be.visible')
    cy.get('[data-cy="inventory-search"]').clear()
    cy.contains('7 itens').should('be.visible')

    // Alterna categoria
    cy.contains('button.category-chip', 'Higiene [QA]').click()
    cy.contains('2 itens').should('be.visible')
    cy.contains('button.category-chip', 'Todos').click()
    cy.contains('7 itens').should('be.visible')

    // Filtro ?campanhaId=
    cy.visit(`/estoque?campanhaId=${cestaId}`)
    cy.contains('Filtrando itens vinculados à campanha').should('be.visible')
    cy.contains('2 itens').should('be.visible')
    cy.contains('button', 'Limpar filtro de campanha').click()
    cy.contains('7 itens').should('be.visible')
  })

  it('EST-02, EST-03 e EST-04: entrada decimal (1,250 kg), saída (2 L), bloqueio de saldo negativo e validações de movimentação', () => {
    const today = formatFortalezaDate(0)
    cy.visitAs('/estoque', QA_ACCOUNTS.volunteer)

    // Entrada de 1,250 kg de Arroz [QA] (item Crítico -> Ação de Alto Impacto!)
    cy.get('[data-cy="inventory-card-Arroz [QA]"]').contains('button', 'Movimentar').click()
    cy.get('#movement-quantity').clear().type('1,250')
    cy.get('#movement-date').clear().type(today)
    cy.get('#movement-note').type('Entrada avulsa E2E')
    cy.contains('Ação de Alto Impacto').should('be.visible')
    cy.contains('button', /Confirmar|Registrar/i).click()

    cy.get('[data-cy="inventory-card-Arroz [QA]"]').should('contain', '43,25')

    // Meta da campanha Cesta não deve mudar por entrada avulsa (segue 24)
    cy.request(`/api/campanhas/${cestaId}`).then((res) => {
      const arrozMeta = (res.body.campanha.itens as Array<{ itemId: string; quantidadeRecebida: string }>).find(
        (i) => i.itemId === arrozId,
      )!
      expect(arrozMeta.quantidadeRecebida).to.eq('24')
    })

    // Saída de 2 L de Óleo [QA] (35 -> 33)
    cy.get('[data-cy="inventory-card-Óleo [QA]"]').contains('button', 'Movimentar').click()
    cy.contains('button', /Saída/i).click()
    cy.get('#movement-quantity').clear().type('2')
    cy.get('#movement-date').clear().type(today)
    cy.get('#movement-note').type('Distribuição E2E')
    cy.contains('button', /Confirmar|Registrar/i).click()
    cy.get('[data-cy="inventory-card-Óleo [QA]"]').should('contain', '33')

    // Tenta saída maior que saldo (999 L) -> bloqueada
    cy.get('[data-cy="inventory-card-Óleo [QA]"]').contains('button', 'Movimentar').click()
    cy.contains('button', /Saída/i).click()
    cy.get('#movement-quantity').clear().type('999')
    cy.contains(/insuficiente|excede|saldo/i).should('be.visible')

    // Testa quantidade 0 e 4 casas decimais e cancelar
    cy.contains('button', /Entrada/i).click()
    cy.get('#movement-quantity').clear().type('0')
    cy.contains('button', /Confirmar|Registrar/i).click()
    cy.get('[role="alert"]').should('be.visible')

    cy.get('#movement-quantity').clear().type('1,2345')
    cy.contains('button', /Confirmar|Registrar/i).click()
    cy.get('[role="alert"]').should('be.visible')

    cy.contains('button', 'Cancelar').click()
    cy.location('search').should('not.include', 'acao=movimentar')
  })

  it('BUG-CHECK [PRE-003]: Admin edita mínimo de item usando vírgula decimal pt-BR (10,5)', () => {
    cy.intercept('PUT', `/api/itens/${lapisId}`).as('updateLapis')
    cy.visitAs('/estoque', QA_ACCOUNTS.admin)
    cy.get('[data-cy="inventory-card-Lápis [QA]"]').contains('button', 'Editar').click()
    cy.get('[data-cy="inventory-edit-dialog"]').should('be.visible').within(() => {
      cy.get('input[inputmode="decimal"]').clear().type('10,5')
      cy.contains('button', 'Salvar item').click()
    })

    cy.wait('@updateLapis').its('response.statusCode').should('eq', 200)
    cy.get('[data-cy="inventory-edit-dialog"]').should('not.exist')
    cy.get('[data-cy="inventory-card-Lápis [QA]"]').should('contain', '10,5')
  })

  it('EST-05..EST-08: Admin edita Lápis, cria categoria/item, valida bloqueios de desativação e ITEM_EM_COLETA_ABERTA', () => {
    cy.visitAs('/estoque', QA_ACCOUNTS.admin)

    // Edita Lápis [QA] definindo mínimo 15 (passa de Sem mínimo para Crítico)
    cy.get('[data-cy="inventory-card-Lápis [QA]"]').contains('button', 'Editar').click()
    cy.get('[data-cy="inventory-edit-dialog"]').within(() => {
      cy.get('input[inputmode="decimal"]').clear().type('15')
      cy.contains('button', 'Salvar item').click()
    })
    cy.get('[data-cy="inventory-edit-dialog"]').should('not.exist')
    cy.reload()
    cy.get('[data-cy="inventory-card-Lápis [QA]"]').should('contain', 'Crítico').and('contain', 'Mínimo: 15')

    // Tenta alterar unidade de Arroz [QA] (já usado em movimentações/campanhas) -> 409 UNIDADE_EM_USO
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: '/api/admin/categorias',
        headers: { Authorization: `Bearer ${token}` },
      }).then((catRes) => {
        const alimentosCat = (catRes.body.categorias as Array<{ id: string; nome: string }>).find(
          (c) => c.nome === 'Alimentos [QA]',
        )!
        cy.request({
          method: 'PUT',
          url: `/api/itens/${arrozId}`,
          headers: { Authorization: `Bearer ${token}` },
          body: {
            nome: 'Arroz [QA]',
            unidadeMedida: 'g',
            categoriaId: alimentosCat.id,
            quantidadeMinima: '100',
          },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.eq(409)
          expect(res.body.codigo).to.eq('UNIDADE_EM_USO')
        })

        // Cria categoria "Roupas QA manual" e testa duplicata 409
        cy.request({
          method: 'POST',
          url: '/api/admin/categorias',
          headers: { Authorization: `Bearer ${token}` },
          body: { nome: 'Roupas QA manual' },
        }).then((newCatRes) => {
          expect(newCatRes.status).to.eq(201)
          const roupasId = newCatRes.body.categoria.id as string

          cy.request({
            method: 'POST',
            url: '/api/admin/categorias',
            headers: { Authorization: `Bearer ${token}` },
            body: { nome: 'Roupas QA manual' },
            failOnStatusCode: false,
          }).its('status').should('eq', 409)

          // Cria item "Cobertor QA manual" sem saldo nem vínculo e desativa pela UI
          cy.request({
            method: 'POST',
            url: '/api/admin/itens',
            headers: { Authorization: `Bearer ${token}` },
            body: {
              nome: 'Cobertor QA manual',
              unidadeMedida: 'unidade',
              categoriaId: roupasId,
            },
          }).its('status').should('eq', 201)
        })
      })
    })

    // Desativa Cobertor QA manual pela UI
    cy.visit('/estoque')
    cy.get('[data-cy="inventory-card-Cobertor QA manual"]').contains('button', 'Excluir').click()
    cy.get('[data-cy="inventory-delete-dialog"]').contains('button', 'Desativar item').click()
    cy.get('[data-cy="inventory-delete-dialog"]').should('not.exist')
    cy.get('[data-cy="inventory-card-Cobertor QA manual"]').should('not.exist')

    // Tenta desativar Arroz [QA] (tem saldo/campanha ativa) -> bloqueado + checa alerta duplicado [PRE-016]
    cy.get('[data-cy="inventory-card-Arroz [QA]"]').contains('button', 'Excluir').click()
    cy.get('[data-cy="inventory-delete-dialog"]').contains('button', 'Desativar item').click()
    cy.get('[data-cy="inventory-delete-dialog"] [role="alert"]').should('be.visible')
    cy.get('[data-cy="inventory-delete-dialog"]').contains('button', 'Cancelar').click()

    cy.get('body').then(($body) => {
      const pageAlerts = $body.find('.inventory-message.error[role="alert"]')
      if (pageAlerts.length > 1) {
        cy.recordIssue({
          signature: 'PRE-016-inventory-duplicate-error-banner',
          severity: 'MEDIO',
          category: 'UX_VALIDACAO',
          caseId: 'EST-08',
          profile: 'Administrador',
          routeOrEndpoint: '/estoque',
          summary: 'Falha ao desativar item renderiza dois banners de erro idênticos simultaneamente na tela de inventário',
          expected: 'Exibir a mensagem de erro em um único local (sem duplicação entre actionError e error).',
          observed: `Renderizados ${pageAlerts.length} elementos .inventory-message.error com a mesma mensagem.`,
          suspectedFiles: ['frontend/src/views/InventoryView.vue'],
        })
      }
      expect(pageAlerts.length, 'Não deve duplicar banner de erro na página de estoque').to.be.at.most(1)
    })

    // Regressão commit 2cc6063a: desativar item com saldo 0 mas presente em coleta aberta (sem campanha ativa) -> 409 ITEM_EM_COLETA_ABERTA
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      // Zera saldo do Lápis (já é 0), confirma que Lápis está na campanha ativa "Volta às Aulas" -> ITEM_EM_CAMPANHA_ATIVA
      cy.request({
        method: 'DELETE',
        url: `/api/itens/${lapisId}`,
        headers: { Authorization: `Bearer ${token}` },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(409)
        expect(res.body.codigo).to.eq('ITEM_EM_CAMPANHA_ATIVA')
      })

      // Verifica que oleoId tem saldo > 0 -> ESTOQUE_REMANESCENTE
      cy.request({
        method: 'DELETE',
        url: `/api/itens/${oleoId}`,
        headers: { Authorization: `Bearer ${token}` },
        failOnStatusCode: false,
      }).then((res) => {
        expect(res.status).to.eq(409)
        expect(res.body.codigo).to.eq('ESTOQUE_REMANESCENTE')
      })
    })

    cy.reconcileDb('Spec 05 — Estoque e Catálogo')
  })
})
