import { QA_ACCOUNTS } from '../../support/commands'
import { formatFortalezaDate } from '../../support/dates'

describe('03 — Fluxo Completo do Doador: Agendamento, Histórico, Cancelamento e Comprovante (DOA-01..DOA-07)', () => {
  let cestaId = ''

  before(() => {
    cy.resetAndSeedDb()
    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const cesta = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Cesta do Sertão',
      )
      expect(cesta).to.exist
      cestaId = cesta!.id
    })
  })

  it('DOA-01: Ana agenda coleta com endereço do perfil, visualiza protocolo e baixa PDF válido', () => {
    const tomorrow = formatFortalezaDate(1)
    cy.visitAs(`/campanhas/${cestaId}/agendar`, QA_ACCOUNTS.ana)

    cy.get('[data-cy="profile-address-preview"]').should('contain', 'Rua de Homologação')
    cy.get('#schedule-qty-0').clear().type('10')
    cy.get('[data-cy="add-item-btn"]').click()
    cy.get('#schedule-qty-1').clear().type('5')
    cy.get('#schedule-date').clear().type(tomorrow)
    cy.get('[data-cy="shift-manha"]').click()
    cy.get('#schedule-notes').type('E2E manual')
    cy.get('[data-cy="submit-schedule"]').click()

    cy.contains('Agendamento registrado com sucesso!').should('be.visible')
    cy.get('[data-cy="confirmation-protocol"]')
      .invoke('text')
      .then((text) => {
        const uuidMatch = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(text)
        expect(uuidMatch, 'Protocolo UUID deve estar visível').to.not.be.null
        const shortId = uuidMatch![0].slice(0, 8)

        cy.get('[data-cy="download-schedule-receipt"]').click()
        cy.contains('Comprovante baixado!').should('be.visible')
        cy.readFile(`cypress/downloads/comprovante-agendamento-${shortId}.pdf`, 'binary')
          .should('include', '%PDF-1.4')
          .and('include', 'Doa')
          .and('include', '%%EOF')
      })

    cy.get('[data-cy="go-to-history"]').click()
    cy.location('pathname').should('eq', '/historico')
  })

  it('DOA-02, DOA-03 e DOA-04: histórico da Ana (isolado de Bruno), 8 filtros, cancelamento de PENDENTE/CONFIRMADO e comprovante PDF', () => {
    cy.visitAs('/historico', QA_ACCOUNTS.ana)

    // 21 fixtures + 1 criado em DOA-01 = 22 registros (2 páginas)
    cy.get('[data-cy="history-results-summary"]').should('contain', '22 registros')
    cy.contains('Bruno Doador').should('not.exist')

    // Navega para página 2 e volta para página 1
    cy.get('nav[aria-label="Paginação do histórico de doações"]').within(() => {
      cy.get('button[aria-label="Página 2"]').click()
    })
    cy.get('[data-cy="history-results-summary"]').should('contain', 'Página 2 de 2')
    cy.get('nav[aria-label="Paginação do histórico de doações"]').within(() => {
      cy.get('button[aria-label="Página 1"]').click()
    })

    // Testa filtro PENDENTE e cancela via diálogo de confirmação
    cy.get('[data-cy="history-filter-PENDENTE"]').click()
    cy.get('[data-cy="history-card-PENDENTE"]').should('have.length.greaterThan', 0)
    cy.get('[data-cy="history-card-PENDENTE"]')
      .last()
      .find('[data-cy="cancel-schedule-btn"]')
      .click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('be.visible')
    cy.get('[data-cy="cancel-dialog-back"]').click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('not.exist')

    cy.get('[data-cy="history-card-PENDENTE"]')
      .last()
      .find('[data-cy="cancel-schedule-btn"]')
      .click()
    cy.get('[data-cy="cancel-dialog-confirm"]').click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('not.exist')

    // Regressão: CONFIRMADO também permite cancelamento pelo doador na UI atual
    cy.get('[data-cy="history-filter-CONFIRMADO"]').click()
    cy.get('[data-cy="history-card-CONFIRMADO"]')
      .first()
      .find('[data-cy="cancel-schedule-btn"]')
      .should('be.visible')
      .click()
    cy.get('[data-cy="cancel-dialog-confirm"]').click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('not.exist')

    // Estados avançados não oferecem cancelamento
    cy.get('[data-cy="history-filter-EM_ROTA"]').click()
    cy.get('[data-cy="history-card-EM_ROTA"]').should('have.length.greaterThan', 0)
    cy.get('[data-cy="history-card-EM_ROTA"] [data-cy="cancel-schedule-btn"]').should('not.exist')

    cy.get('[data-cy="history-filter-COLETADO"]').click()
    cy.get('[data-cy="history-card-COLETADO"]').should('have.length.greaterThan', 0)
    cy.get('[data-cy="history-card-COLETADO"] [data-cy="cancel-schedule-btn"]').should('not.exist')

    // Cancelado e Recusado não exibem comprovante
    cy.get('[data-cy="history-filter-CANCELADO"]').click()
    cy.get('[data-cy="history-card-CANCELADO"]').first().should('contain', 'Sem comprovante')
    cy.get('[data-cy="history-filter-RECUSADO"]').click()
    cy.get('[data-cy="history-card-RECUSADO"]').first().should('contain', 'Sem comprovante')

    // Concluído exibe quantidades reais recebidas (8 kg) e abre modal de comprovante com download PDF
    cy.get('[data-cy="history-filter-CONCLUIDO"]').click()
    cy.get('[data-cy="history-card-CONCLUIDO"]')
      .first()
      .should('contain', '8 kg')
      .find('[data-cy="open-receipt-btn"]')
      .click()

    cy.get('[data-cy="receipt-modal"]').should('be.visible')
    cy.get('[data-cy="receipt-donor-name"]').should('contain', 'Ana Doadora')
    cy.get('[data-cy="receipt-items"]').should('contain', '8 kg').and('contain', 'previsto: 10 kg')
    cy.get('[data-cy="receipt-hash"]')
      .invoke('text')
      .then((hashText) => {
        const match = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(hashText)
        expect(match).to.not.be.null
        const shortId = match![0].slice(0, 8)
        cy.get('[data-cy="download-donation-receipt"]').click()
        cy.contains('Baixado com sucesso!').should('be.visible')
        cy.readFile(`cypress/downloads/comprovante-doacao-${shortId}.pdf`, 'binary')
          .should('include', '%PDF-1.4')
          .and('include', '%%EOF')
      })

    cy.get('[data-cy="receipt-close-btn"]').click()
    cy.get('[data-cy="receipt-modal"]').should('not.exist')

    // Cancelamentos não alteraram progresso da Cesta do Sertão (segue 24%)
    cy.request(`/api/campanhas/${cestaId}`).then((res) => {
      const items = res.body.campanha.itens as Array<{ quantidadeRecebida: string; percentual: number }>
      expect(items[0]!.quantidadeRecebida).to.eq('24')
      expect(items[0]!.percentual).to.eq(24)
    })
  })

  it('DOA-05 e DOA-06: sem-endereco@teste.example valida ausência de endereço, regras negativas e conclui com novo endereço', () => {
    const yesterday = formatFortalezaDate(-1)
    const tomorrow = formatFortalezaDate(1)
    const afterDeadline = formatFortalezaDate(90)

    cy.visitAs('/historico', QA_ACCOUNTS.noAddress)
    cy.get('[data-cy="history-empty-state"]').should('be.visible')

    cy.visit(`/campanhas/${cestaId}/agendar`)
    cy.get('[data-cy="address-mode-new"]').should('have.attr', 'aria-pressed', 'true')

    // Tenta usar endereço do perfil sem ter endereço
    cy.get('[data-cy="address-mode-profile"]').click()
    cy.get('[data-cy="missing-profile-address"]').should('be.visible')

    // Remove todos os itens
    cy.get('[data-cy="remove-item-0"]').click()
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Selecione ao menos um item para doar.').should('be.visible')

    // Quantidade 0 e 4 casas decimais
    cy.get('[data-cy="add-item-btn"]').click()
    cy.get('#schedule-qty-0').clear().type('0')
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Informe quantidades positivas com até 3 casas decimais.').should('be.visible')

    cy.get('#schedule-qty-0').clear().type('1,2345')
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Informe quantidades positivas com até 3 casas decimais.').should('be.visible')

    // Ontem e após prazo
    cy.get('#schedule-qty-0').clear().type('3')
    cy.get('#schedule-date').clear().type(yesterday)
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('A data de coleta não pode ser anterior a hoje.').should('be.visible')

    cy.get('#schedule-date').clear().type(afterDeadline)
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('A data de coleta não pode ultrapassar o encerramento da campanha.').should('be.visible')

    // Preenche novo endereço válido e conclui
    cy.get('[data-cy="address-mode-new"]').click()
    cy.get('#addr-street').type('Rua Nova Solidária')
    cy.get('#addr-number').type('250')
    cy.get('#addr-district').type('Combate')
    cy.get('#addr-city').type('Quixadá')
    cy.get('#addr-state').type('CE')
    cy.get('#addr-zip').type('63900000')
    cy.get('#schedule-date').clear().type(tomorrow)
    cy.get('[data-cy="shift-tarde"]').click()
    cy.get('[data-cy="submit-schedule"]').click()

    cy.contains('Agendamento registrado com sucesso!').should('be.visible')
  })

  it('DOA-07: Bruno visualiza apenas seus 7 agendamentos e banco permanece consistente', () => {
    cy.visitAs('/historico', QA_ACCOUNTS.bruno)
    cy.get('[data-cy="history-results-summary"]').should('contain', '7 registros')
    cy.contains('E2E manual').should('not.exist')
    cy.reconcileDb('Spec 03 — Fluxo do Doador')
  })
})
