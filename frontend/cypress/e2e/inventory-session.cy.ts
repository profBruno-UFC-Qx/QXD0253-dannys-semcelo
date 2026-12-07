describe('sessões do inventário', () => {
  it('ignora um 401 antigo depois da troca de sessão em outra aba', () => {
    cy.intercept('GET', '/auth/me', (req) => {
      req.reply({ usuario: { id: req.headers.authorization === 'Bearer old' ? 'old' : 'new', nome: 'Voluntário', papel: 'VOLUNTARIO' } })
    })
    cy.intercept('GET', '/api/categorias', { categorias: [] })
    cy.intercept('GET', '/api/itens?*', (req) => {
      if (req.headers.authorization === 'Bearer old') req.reply({ statusCode: 401, delay: 1500, body: { erro: 'Token expirado' } })
      else req.reply({ itens: [], page: 1, limit: 20, total: 0, totalPaginas: 0 })
    }).as('stock')
    cy.visit('/estoque', { onBeforeLoad(win) { win.localStorage.setItem('conecta-sertao-token', 'old') } })
    cy.contains('Inventário de Estoque').should('be.visible')
    cy.window().then((win) => {
      win.localStorage.setItem('conecta-sertao-token', 'new')
      win.dispatchEvent(new win.StorageEvent('storage', { key: 'conecta-sertao-token', oldValue: 'old', newValue: 'new', storageArea: win.localStorage }))
    })
    cy.wait('@stock')
    cy.wait('@stock')
    cy.location('pathname').should('equal', '/estoque')
    cy.get('[role="alert"]').should('not.exist')
    cy.window().its('localStorage').invoke('getItem', 'conecta-sertao-token').should('equal', 'new')
  })
})
