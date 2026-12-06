import { QA_ACCOUNTS } from '../../support/commands'

describe('01 — Visita Pública, Mural, Detalhe, Sobre e 404 (PUB-01..PUB-04)', () => {
  before(() => {
    cy.resetAndSeedDb()
  })

  it('verifica saúde operacional da API (/health e /health/db)', () => {
    cy.request('/health').then((res) => {
      expect(res.status).to.eq(200)
      expect(res.body.status).to.eq('ok')
    })
    cy.request('/health/db').then((res) => {
      expect(res.status).to.eq(200)
    })
  })

  it('PUB-01: filtra categorias no mural, redefine paginação e oculta rascunhos/encerradas/futuras/vencidas', () => {
    cy.visit('/')
    cy.contains('Doação Central').should('be.visible')
    cy.contains('22 campanhas').should('be.visible')

    // Mural público não pode expor rascunhos, encerrada, futura ou vencida
    cy.contains('[QA] Rascunho editável').should('not.exist')
    cy.contains('[QA] Rascunho para excluir').should('not.exist')
    cy.contains('[QA] Encerrada com histórico').should('not.exist')
    cy.contains('[QA] Ativa futura').should('not.exist')
    cy.contains('[QA] Ativa vencida').should('not.exist')

    // Navega para página 2 e troca categoria — página deve voltar para 1
    cy.get('nav[aria-label="Paginação das campanhas"]').within(() => {
      cy.get('button[aria-label="Página 2"]').click()
    })
    cy.url().should('include', 'page=2')

    cy.get('[data-cy="category-filter-Higiene [QA]"]').click()
    cy.url().should('not.include', 'page=2')
    cy.contains('[QA] Higiene Solidária').should('be.visible')
    cy.contains('1 campanha').should('be.visible')

    cy.get('[data-cy="category-filter-Educação [QA]"]').click()
    cy.contains('[QA] Volta às Aulas').should('be.visible')
    cy.contains('1 campanha').should('be.visible')

    cy.get('[data-cy="category-filter-all"]').click()
    cy.contains('22 campanhas').should('be.visible')
  })

  it('PUB-02: percorre paginação, abre detalhe da Cesta do Sertão (24%) e retorna preservando contexto', () => {
    cy.visit('/')
    cy.get('nav[aria-label="Paginação das campanhas"]').within(() => {
      cy.get('button[aria-label="Página 2"]').click()
    })
    cy.contains('Página 2 de 2').should('be.visible')

    cy.get('nav[aria-label="Paginação das campanhas"]').within(() => {
      cy.get('button[aria-label="Página 1"]').click()
    })

    // Localiza Cesta do Sertão (pode estar na página 1 ou 2 conforme ordenação por data/id)
    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const cesta = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Cesta do Sertão',
      )
      expect(cesta, 'Cesta do Sertão deve estar pública').to.exist
      cy.visit(`/campanhas/${cesta!.id}?page=1`)
    })

    cy.contains('h1', '[QA] Cesta do Sertão').should('be.visible')
    cy.contains('24%').should('be.visible')
    cy.contains('Arroz [QA]').should('be.visible')
    cy.contains('Feijão [QA]').should('be.visible')
    cy.contains('Arrecadado: 24 kg').should('be.visible')
    cy.contains('Meta: 100 kg').should('be.visible')

    cy.get('[data-cy="detail-back-btn"]').click()
    cy.location('pathname').should('eq', '/')
  })

  it('PUB-03: abre Higiene Solidária (metas zeradas), testa compartilhamento e trata campanha inexistente', () => {
    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const higiene = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Higiene Solidária',
      )
      expect(higiene).to.exist
      cy.visit(`/campanhas/${higiene!.id}`, {
        onBeforeLoad(win) {
          Object.defineProperty(win.navigator, 'share', { value: undefined, configurable: true })
          Object.defineProperty(win.navigator, 'clipboard', {
            value: { writeText: cy.stub().as('clipboardWrite').resolves() },
            configurable: true,
          })
        },
      })
    })

    cy.contains('h1', '[QA] Higiene Solidária').should('be.visible')
    cy.contains('0%').should('be.visible')
    cy.get('[data-cy="detail-share-btn"]').click()
    cy.get('@clipboardWrite').should('have.been.calledOnce')
    cy.contains('Link da campanha copiado.').should('be.visible')

    // Campanha inexistente
    cy.visit('/campanhas/00000000-0000-4000-8000-000000000000')
    cy.contains('Campanha não encontrada ou indisponível.').should('be.visible')
    cy.contains('Voltar ao mural').click()
    cy.location('pathname').should('eq', '/')
  })

  it('PUB-04: valida fallback de capa ausente, página /sobre com indicadores ao vivo e rotas 404', () => {
    cy.visit('/')
    cy.get('.campaign-image-fallback').should('have.length.greaterThan', 0)

    cy.visit('/sobre')
    cy.contains('Instituto Conecta Sertão').should('be.visible')
    cy.contains('Sertão Central').should('be.visible')
    cy.get('.about-metrics').should('contain', '22')
    cy.contains('a', 'Explorar campanhas').should('have.attr', 'href', '/')

    // Rota inexistente pública -> 404
    cy.visit('/rota-totalmente-inexistente')
    cy.contains('404').should('be.visible')
    cy.contains('Página não encontrada').should('be.visible')
    cy.contains('Voltar ao início').click()
    cy.location('pathname').should('eq', '/')

    // Rota inexistente sob /admin/* -> 404 com layout público (sem drawer administrativo)
    cy.visitAs('/admin/nao-existe', QA_ACCOUNTS.admin)
    cy.contains('404').should('be.visible')
    cy.get('.admin-drawer').should('not.exist')
  })
})
