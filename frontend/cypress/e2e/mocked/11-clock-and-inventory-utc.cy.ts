describe('11 — Relógio America/Fortaleza e Data Padrão no Estoque (UTC vs Fortaleza)', () => {
  it('BUG-CHECK [PRE-007]: data padrão da movimentação às 22:30 Fortaleza (01:30 UTC do dia seguinte) deve ser hoje em Fortaleza, não amanhã UTC', () => {
    // 2026-12-07T01:30:00Z = 2026-12-06 22:30 em America/Fortaleza (UTC-3)
    const lateFortalezaEvening = new Date('2026-12-07T01:30:00.000Z').getTime()
    cy.clock(lateFortalezaEvening, ['Date'])

    cy.intercept('GET', '/auth/me', {
      statusCode: 200,
      body: { usuario: { id: '10000000-0000-4000-8000-000000000001', nome: 'Voluntária', papel: 'VOLUNTARIO' } },
    })
    cy.intercept('GET', '/api/categorias', { categorias: [] })
    cy.intercept('GET', '/api/itens?*', {
      statusCode: 200,
      body: {
        itens: [
          {
            id: '33333333-3333-4333-8333-333333333331',
            nome: 'Arroz [QA]',
            unidadeMedida: 'kg',
            categoria: { id: '99999999-9999-4999-8999-999999999991', nome: 'Alimentos [QA]' },
            quantidadeAtual: '42',
            quantidadeMinima: '100',
          },
        ],
        page: 1,
        limit: 20,
        total: 1,
        totalPaginas: 1,
      },
    })

    cy.visit('/estoque?acao=movimentar&itemId=33333333-3333-4333-8333-333333333331', {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-clock')
      },
    })

    cy.get('#movement-date')
      .invoke('val')
      .then((dateValue) => {
        const isFortalezaToday = dateValue === '2026-12-06'
        if (!isFortalezaToday) {
          cy.recordIssue({
            signature: 'PRE-007-inventory-utc-date-shift',
            severity: 'ALTO',
            category: 'BUG_FUNCIONAL',
            caseId: 'EST-02 / Seção 11 (Fortaleza)',
            profile: 'Voluntário',
            routeOrEndpoint: '/estoque?acao=movimentar',
            summary: 'Data padrão de movimentação de estoque usa UTC (toISOString) em vez de America/Fortaleza, avançando para amanhã após 21h',
            expected: 'Às 22:30 de 06/12/2026 em Fortaleza, o campo #movement-date deve iniciar em 2026-12-06.',
            observed: `#movement-date iniciou com "${String(dateValue)}".`,
            suspectedFiles: ['frontend/src/views/InventoryView.vue', 'frontend/src/components/inventory/InventoryMovementForm.vue'],
          })
        }
        expect(dateValue, 'Data padrão deve seguir o dia civil de Fortaleza (2026-12-06)').to.eq('2026-12-06')
      })
  })
})
