const admin = { id: '10000000-0000-4000-8000-000000000001', nome: 'Gestor', papel: 'ADMINISTRADOR' }
const schedule = {
  id: '20000000-0000-4000-8000-000000000001', doacaoId: '30000000-0000-4000-8000-000000000001',
  campanhaId: null, doadorId: '40000000-0000-4000-8000-000000000001', status: 'PENDENTE',
  dataColeta: '2099-01-01', turno: 'MANHA', observacoes: 'Portão azul', criadoEm: '2026-12-01T12:00:00Z',
  doador: { id: '40000000-0000-4000-8000-000000000001', nome: 'Ana Doadora', email: 'ana@example.test', telefone: '88999990000' },
  campanha: null,
  endereco: { rua: 'Rua Central', numero: '10', complemento: null, bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000', pontoReferencia: 'Praça' },
  itens: [{ itemId: '50000000-0000-4000-8000-000000000001', nome: 'Arroz', unidadeMedida: 'kg', quantidadePrevista: '2', quantidadeRecebida: '0' }],
}

function openManagement(status = 'PENDENTE') {
  let current = { ...schedule, status }
  cy.intercept('GET', '/auth/me', { usuario: admin })
  cy.intercept('GET', '/api/agendamentos/campanhas?*', { campanhas: [], pagina: 1, totalPaginas: 0 })
  cy.intercept('GET', '/api/agendamentos?*', (req) => {
    req.reply({ agendamentos: [current], pagina: 1, limite: 20, total: 1, totalPaginas: 1 })
  }).as('list')
  cy.intercept('PATCH', '/api/agendamentos/*/status', (req) => {
    current = { ...current, status: req.body.status, observacoes: req.body.observacoes ?? current.observacoes }
    req.reply({ agendamento: current })
  }).as('change')
  cy.visit('/agendamentos', { onBeforeLoad(win) { win.localStorage.setItem('conecta-sertao-token', 'manager') } })
  cy.contains('Ana Doadora').should('be.visible')
}

describe('gestão de agendamentos', () => {
  it('exibe os detalhes estruturados e solicita confirmação antes de cancelar', () => {
    openManagement()
    cy.get('button[aria-label="Ver detalhes"]').click()
    cy.get('.details-dialog').within(() => {
      cy.contains('Doador e contato').should('be.visible')
      cy.contains('ana@example.test').should('be.visible')
      cy.contains('Rua Central').should('be.visible')
      cy.contains('Previsto: 2 kg').should('be.visible')
      cy.get('button[aria-label="Fechar detalhes"]').click()
    })
    cy.get('button[aria-label="Cancelar"]').click()
    cy.get('@change.all').should('have.length', 0)
    cy.get('.q-dialog').contains('Voltar').click()
    cy.get('@change.all').should('have.length', 0)
    cy.get('button[aria-label="Cancelar"]').click()
    cy.get('textarea').type('Doador indisponível')
    cy.get('.q-dialog').contains('button', /^Cancelar$/).click()
    cy.wait('@change').its('request.body').should('deep.equal', { status: 'CANCELADO', observacoes: 'Portão azul\nCancelar: Doador indisponível' })
    cy.contains('td', 'Cancelado').should('be.visible')
  })

  it('preserva a conferência antes da integração com o estoque', () => {
    openManagement('COLETADO')
    cy.get('button[aria-label="Conferir recebimento"]').click()
    cy.get('.q-dialog input').type('1.5')
    cy.contains('button', 'Concluir recebimento').click()
    cy.wait('@change').its('request.body').should('deep.equal', {
      status: 'CONCLUIDO', itens: [{ itemId: schedule.itens[0].itemId, quantidadeRecebida: '1.5' }],
    })
    cy.contains('td', 'Concluído').should('be.visible')
  })
})
