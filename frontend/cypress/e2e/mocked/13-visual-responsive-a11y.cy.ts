describe('13 — Qualidade Visual, Responsividade (360px e Desktop) e Acessibilidade (VIS-01)', () => {
  const sampleCampaign = {
    id: '11111111-1111-4111-8111-111111111111',
    titulo: '[QA] Cesta do Sertão',
    descricao: 'Arrecadação solidária para famílias de Quixadá.',
    fotoUrl: null,
    inicioEm: '2026-11-01',
    encerraEm: '2027-01-01',
    status: 'ATIVA',
    criadoEm: '2026-11-01T10:00:00Z',
    progressoMedio: 24,
  }

  function assertNoHorizontalOverflow(routeLabel: string) {
    cy.document().then((doc) => {
      const overflowPx = doc.documentElement.scrollWidth - doc.documentElement.clientWidth
      if (overflowPx > 4) {
        cy.recordIssue({
          signature: `vis-overflow-${routeLabel}`,
          severity: 'MEDIO',
          category: 'ACESSIBILIDADE_VISUAL',
          caseId: 'VIS-01',
          routeOrEndpoint: routeLabel,
          summary: `Overflow horizontal detectado em ${routeLabel} (${overflowPx}px excedentes)`,
          expected: 'Layout responsivo sem corte nem rolagem horizontal indesejada.',
          observed: `scrollWidth=${doc.documentElement.scrollWidth}, clientWidth=${doc.documentElement.clientWidth}`,
        })
      }
      expect(overflowPx, `Sem overflow horizontal em ${routeLabel}`).to.be.at.most(4)
    })
  }

  beforeEach(() => {
    cy.intercept('GET', '/api/categorias', { categorias: [{ id: 'c1', nome: 'Alimentos [QA]' }] })
    cy.intercept('GET', '/api/campanhas?*', {
      campanhas: [sampleCampaign],
      pagina: 1,
      limite: 20,
      total: 1,
      totalPaginas: 1,
    })
    cy.intercept('GET', `/api/campanhas/${sampleCampaign.id}`, {
      campanha: {
        ...sampleCampaign,
        itens: [
          {
            itemId: 'i1',
            nome: 'Arroz',
            unidadeMedida: 'kg',
            quantidadeMeta: '100',
            quantidadeRecebida: '24',
            percentual: 24,
          },
        ],
      },
    })
  })

  it('VIS-01 (Mobile 360px): mural, detalhe, /sobre, /login e /404 renderizam sem overflow horizontal e com ações móveis utilizáveis', () => {
    cy.viewport(360, 800)

    cy.visit('/')
    cy.contains('[QA] Cesta do Sertão').should('be.visible')
    cy.get('.app-mobile-nav').should('be.visible')
    assertNoHorizontalOverflow('mobile:/')

    cy.visit(`/campanhas/${sampleCampaign.id}`)
    cy.contains('h1', '[QA] Cesta do Sertão').should('be.visible')
    assertNoHorizontalOverflow('mobile:/campanhas/:id')

    cy.visit('/sobre')
    cy.contains('Instituto Conecta Sertão').should('be.visible')
    assertNoHorizontalOverflow('mobile:/sobre')

    cy.visit('/login')
    cy.get('[data-cy="auth-submit"]').should('be.visible')
    assertNoHorizontalOverflow('mobile:/login')

    cy.visit('/nao-existe-mobile')
    cy.contains('404').should('be.visible')
    assertNoHorizontalOverflow('mobile:/404')
  })

  it('VIS-01 (Desktop 1280px): navegação principal e telas sem overflow horizontal e fechamento de diálogos por Esc', () => {
    cy.viewport(1280, 800)

    cy.visit('/')
    cy.contains('Doação Central').should('be.visible')
    assertNoHorizontalOverflow('desktop:/')

    cy.visit('/sobre')
    assertNoHorizontalOverflow('desktop:/sobre')

    cy.visit(`/campanhas/${sampleCampaign.id}`)
    cy.get('[data-cy="campaign-donate-cta"]').should('be.visible')
    assertNoHorizontalOverflow('desktop:/campanhas/:id')

    // Fecha diálogo de confirmação no histórico com tecla Esc
    cy.intercept('GET', '/auth/me', {
      usuario: { id: 'u1', nome: 'Ana', papel: 'DOADOR' },
    })
    cy.intercept('GET', '/api/agendamentos?*', {
      agendamentos: [
        {
          id: '44444444-4444-4444-8444-444444444443',
          doacaoId: '55555555-5555-4555-8555-555555555551',
          campanhaId: sampleCampaign.id,
          doadorId: 'u1',
          campanha: { id: sampleCampaign.id, titulo: sampleCampaign.titulo },
          status: 'PENDENTE',
          dataColeta: '2026-12-20',
          turno: 'MANHA',
          observacoes: null,
          endereco: {
            rua: 'Rua Central',
            numero: '10',
            complemento: null,
            bairro: 'Centro',
            cidade: 'Quixadá',
            uf: 'CE',
            cep: '63900000',
            pontoReferencia: null,
          },
          itens: [
            {
              itemId: 'i1',
              nome: 'Arroz',
              unidadeMedida: 'kg',
              quantidadePrevista: '10',
              quantidadeRecebida: '0',
            },
          ],
          criadoEm: '2026-12-06T12:00:00Z',
        },
      ],
      pagina: 1,
      limite: 20,
      total: 1,
      totalPaginas: 1,
    })

    cy.visit('/historico', {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-vis')
      },
    })
    cy.get('[data-cy="cancel-schedule-btn"]').click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('be.visible')
    cy.get('body').type('{esc}')
    cy.get('[data-cy="cancel-confirm-dialog"]').should('not.exist')
  })
})
