import { QA_ACCOUNTS } from '../../support/commands'
import { formatFortalezaDate } from '../../support/dates'

describe('04 — Operação Integrada de Coletas, Conferência, Estoque, Metas e CSV (Seção 6)', () => {
  let cestaId = ''
  let arrozId = ''
  let feijaoId = ''
  let targetScheduleId = ''

  before(() => {
    cy.resetAndSeedDb()

    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      const cesta = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Cesta do Sertão',
      )
      expect(cesta).to.exist
      cestaId = cesta!.id

      cy.request(`/api/campanhas/${cestaId}`).then((detailRes) => {
        const itens = detailRes.body.campanha.itens as Array<{ itemId: string; nome: string }>
        arrozId = itens.find((i) => i.nome.includes('Arroz'))!.itemId
        feijaoId = itens.find((i) => i.nome.includes('Feijão'))!.itemId

        // Cria o agendamento dedicado da Ana para o ciclo completo da Seção 6
        cy.loginByApi(QA_ACCOUNTS.ana).then(({ token }) => {
          cy.request({
            method: 'POST',
            url: '/api/agendamentos',
            headers: { Authorization: `Bearer ${token}` },
            body: {
              campanhaId: cestaId,
              dataColeta: formatFortalezaDate(1),
              turno: 'MANHA',
              usarEnderecoPerfil: true,
              observacoes: 'E2E operacao completa',
              itens: [
                { itemId: arrozId, quantidadePrevista: '10' },
                { itemId: feijaoId, quantidadePrevista: '5' },
              ],
            },
          }).then((createRes) => {
            expect(createRes.status).to.eq(201)
            targetScheduleId = createRes.body.agendamento.id
          })
        })
      })
    })
  })

  it('valida alias /admin/agendamentos, KPIs, filtros, paginação e busca na gestão de coletas', () => {
    cy.visitAs('/admin/agendamentos', QA_ACCOUNTS.volunteer)
    cy.contains('h1', 'Agendamentos de Coleta').should('be.visible')
    cy.contains('29 agendamentos encontrados').should('be.visible')

    // Paginação
    cy.get('nav[aria-label="Paginação dos agendamentos"]').within(() => {
      cy.get('button[aria-label="Página 2"]').click()
    })
    cy.get('nav[aria-label="Paginação dos agendamentos"]').within(() => {
      cy.get('button[aria-label="Página 1"]').click()
    })

    // Filtro por status Concluído e limpeza
    cy.get('[data-cy="schedule-status-filter-CONCLUIDO"]').click()
    cy.contains('td', 'Concluído').should('be.visible')
    cy.get('[data-cy="schedule-clear-filters"]').click()
    cy.contains('29 agendamentos encontrados').should('be.visible')

    // Busca por Ana
    cy.get('[data-cy="schedule-search"]').type('Ana Doadora')
    cy.contains('Ana Doadora').should('be.visible')
    cy.get('[data-cy="schedule-clear-filters"]').click()
  })

  it('executa ciclo completo PENDENTE → CONFIRMADO → EM_ROTA → COLETADO → CONCLUIDO conferindo estoque, metas e histórico', () => {
    cy.visitAs('/agendamentos', QA_ACCOUNTS.volunteer)

    // O agendamento criado no before é o mais recente -> aparece na página 1
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).should('be.visible').within(() => {
      cy.get('button[aria-label="Ver detalhes"]').click()
    })
    cy.get('.details-dialog').should('be.visible').within(() => {
      cy.contains('Ana Doadora').should('be.visible')
      cy.contains('E2E operacao completa').should('be.visible')
      cy.contains('Previsto: 10 kg').should('be.visible')
      cy.get('button[aria-label="Fechar detalhes"]').click()
    })

    // PENDENTE -> CONFIRMADO
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"] button[aria-label="Confirmar"]`).click()
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).should('contain', 'Confirmado')
    cy.reload()
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).should('contain', 'Confirmado')

    // CONFIRMADO -> EM_ROTA
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"] button[aria-label="Iniciar rota"]`).click()
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).should('contain', 'Em rota')

    // EM_ROTA -> COLETADO (ainda sem alterar saldo ou meta)
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"] button[aria-label="Marcar coletado"]`).click()
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).should('contain', 'Coletado')

    // Confirma que estoque e metas ainda NÃO foram alterados antes da conclusão
    cy.request(`/api/campanhas/${cestaId}`).then((res) => {
      const items = res.body.campanha.itens as Array<{ itemId: string; quantidadeRecebida: string }>
      expect(items.find((i) => i.itemId === arrozId)!.quantidadeRecebida).to.eq('24')
      expect(items.find((i) => i.itemId === feijaoId)!.quantidadeRecebida).to.eq('24')
    })

    // Abre conferência: testa todos zero (deve falhar)
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"] button[aria-label="Conferir recebimento"]`).click()
    cy.get('[data-cy="conference-dialog"]').should('be.visible').within(() => {
      cy.get('input').eq(0).clear().type('0')
      cy.get('input').eq(1).clear().type('0')
      cy.contains('button', 'Concluir recebimento').click()
      cy.get('[role="alert"]').should('not.be.empty')

      // Informa recebimento real selecionando pelo rótulo (independente da ordem no SQL): 8 arroz e 4 feijão
      cy.contains('label', 'Arroz [QA]').find('input').clear().type('8')
      cy.contains('label', 'Feijão [QA]').find('input').clear().type('4')
      cy.contains('button', 'Concluir recebimento').click()
    })

    cy.get('[data-cy="conference-dialog"]').should('not.exist')
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).should('contain', 'Concluído')
    // Estado final não oferece nova transição
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"] button[aria-label="Conferir recebimento"]`).should('not.exist')

    // Confere metas da Cesta: 24+8=32 e 24+4=28
    cy.request(`/api/campanhas/${cestaId}`).then((res) => {
      const items = res.body.campanha.itens as Array<{ itemId: string; quantidadeRecebida: string; percentual: number }>
      const arroz = items.find((i) => i.itemId === arrozId)!
      const feijao = items.find((i) => i.itemId === feijaoId)!
      expect(arroz.quantidadeRecebida).to.eq('32')
      expect(arroz.percentual).to.eq(32)
      expect(feijao.quantidadeRecebida).to.eq('28')
      expect(feijao.percentual).to.eq(28)
    })

    // Confere estoque: Arroz 42+8=50, Feijão 72+4=76
    cy.loginByApi(QA_ACCOUNTS.volunteer).then(({ token }) => {
      cy.request({
        url: '/api/itens?page=1&limit=50',
        headers: { Authorization: `Bearer ${token}` },
      }).then((invRes) => {
        const stock = invRes.body.itens as Array<{ id: string; quantidadeAtual: string }>
        expect(Number(stock.find((i) => i.id === arrozId)!.quantidadeAtual)).to.eq(50)
        expect(Number(stock.find((i) => i.id === feijaoId)!.quantidadeAtual)).to.eq(76)
      })
    })
  })

  it('BUG-CHECK [PRE-008]: verifica se tabela de gestão e CSV /api/agendamentos/relatorio exibem quantidades recebidas em CONCLUIDO', () => {
    cy.visitAs('/agendamentos', QA_ACCOUNTS.volunteer)
    cy.get(`[data-cy="schedule-row-${targetScheduleId}"]`).then(($row) => {
      const rowText = $row.text()
      const showsReceived = rowText.includes('8 kg') && rowText.includes('4 kg')
      if (!showsReceived) {
        cy.recordIssue({
          signature: 'PRE-008-management-table-concluido-qty',
          severity: 'MEDIO',
          category: 'BUG_FUNCIONAL',
          caseId: 'Seção 6 / Seção 11',
          profile: 'Voluntário',
          routeOrEndpoint: '/agendamentos',
          summary: 'Tabela de gestão exibe quantidades previstas (10 kg / 5 kg) em vez de recebidas (8 kg / 4 kg) para coletas CONCLUIDO',
          expected: 'Coletas CONCLUIDO devem refletir as quantidades efetivamente recebidas (8 kg de Arroz, 4 kg de Feijão), alinhado ao histórico do doador.',
          observed: `Texto da linha: ${rowText.slice(0, 260)}`,
          suspectedFiles: ['frontend/src/views/ScheduleManagementView.vue'],
        })
      }
      expect(showsReceived, 'Linha CONCLUIDO deve exibir quantidades recebidas (8 kg e 4 kg)').to.eq(true)
    })

    cy.loginByApi(QA_ACCOUNTS.volunteer).then(({ token }) => {
      cy.request({
        url: '/api/agendamentos/relatorio?status=CONCLUIDO',
        headers: { Authorization: `Bearer ${token}` },
      }).then((csvRes) => {
        expect(csvRes.status).to.eq(200)
        const lines = String(csvRes.body).split(/\r?\n/)
        const targetLine = lines.find((line) => line.includes(targetScheduleId))
        expect(targetLine, 'CSV deve conter o agendamento concluído').to.be.a('string')
        const csvShowsReceived = targetLine!.includes('8 kg') && targetLine!.includes('4 kg')
        if (!csvShowsReceived) {
          cy.recordIssue({
            signature: 'PRE-008-csv-export-concluido-qty',
            severity: 'MEDIO',
            category: 'BUG_FUNCIONAL',
            caseId: 'Seção 6 / Relatório CSV',
            profile: 'Voluntário',
            routeOrEndpoint: 'GET /api/agendamentos/relatorio?status=CONCLUIDO',
            summary: 'Exportação CSV server-side (/api/agendamentos/relatorio) exporta quantidades previstas em vez de recebidas para CONCLUIDO',
            expected: 'Relatório CSV de coletas concluídas deve exportar quantidades efetivamente recebidas (8 kg e 4 kg).',
            observed: `Linha CSV: ${targetLine}`,
            suspectedFiles: ['backend/src/controllers/schedule.controller.ts'],
          })
        }
        expect(csvShowsReceived, 'CSV de CONCLUIDO deve exportar quantidades recebidas').to.eq(true)
      })
    })
  })

  it('BUG-CHECK [PRE-002 e PRE-016]: conferência aceita vírgula decimal pt-BR (8,5) e não deixa role="alert" vazio/stale', () => {
    // Usa um agendamento COLETADO existente do seed
    cy.visitAs('/agendamentos', QA_ACCOUNTS.volunteer)
    cy.get('[data-cy="schedule-status-filter-COLETADO"]').click()
    cy.get('tbody tr').first().find('button[aria-label="Conferir recebimento"]').click()

    cy.get('[data-cy="conference-dialog"]').then(($dialog) => {
      const emptyAlerts = $dialog.find('[role="alert"]').filter((_, el) => el.textContent?.trim() === '')
      if (emptyAlerts.length > 0) {
        cy.recordIssue({
          signature: 'PRE-016-conference-empty-role-alert',
          severity: 'MEDIO',
          category: 'ACESSIBILIDADE_VISUAL',
          caseId: 'Seção 6 / VIS-01',
          profile: 'Voluntário',
          routeOrEndpoint: '/agendamentos (modal conferência)',
          summary: 'Modal de conferência renderiza <p role="alert"> vazio permanentemente no DOM e duplica banner de erro',
          expected: 'Renderizar elemento role="alert" somente quando houver mensagem de erro ativa.',
          observed: `Encontrados ${emptyAlerts.length} elemento(s) role="alert" vazios no modal.`,
          suspectedFiles: ['frontend/src/views/ScheduleManagementView.vue'],
        })
      }
      expect(emptyAlerts.length, 'Não deve existir role="alert" vazio no modal de conferência').to.eq(0)
    })

    // Testa preenchimento com vírgula decimal pt-BR ("1,5")
    cy.intercept('PATCH', '/api/agendamentos/*/status').as('completeWithComma')
    cy.get('[data-cy="conference-dialog"]').within(() => {
      cy.get('input').eq(0).clear().type('1,5')
      cy.get('input').eq(1).clear().type('2,5')
      cy.contains('button', 'Concluir recebimento').click()
    })
    cy.wait('@completeWithComma').its('response.statusCode').should('eq', 200)
    cy.get('[data-cy="conference-dialog"]').should('not.exist')
  })

  it('valida modal de confirmação com motivo em RECUSADO/CANCELADO, permissão de Admin e reconciliação SQL', () => {
    cy.visitAs('/agendamentos', QA_ACCOUNTS.volunteer)

    // PENDENTE -> RECUSADO com motivo
    cy.get('[data-cy="schedule-status-filter-PENDENTE"]').click()
    cy.get('tbody tr').first().find('button[aria-label="Recusar"]').click()
    cy.get('[data-cy="schedule-action-dialog"]').should('be.visible').within(() => {
      cy.get('textarea').type('Endereço fora da rota')
      cy.contains('button', /^Recusar$/).click()
    })
    cy.get('[data-cy="schedule-action-dialog"]').should('not.exist')

    // Admin executa CONFIRMADO -> CANCELADO confirmando mesma permissão operacional
    cy.visitAs('/agendamentos', QA_ACCOUNTS.admin)
    cy.get('[data-cy="schedule-status-filter-CONFIRMADO"]').click()
    cy.get('tbody tr').first().find('button[aria-label="Cancelar"]').click()
    cy.get('[data-cy="schedule-action-dialog"]').should('be.visible').within(() => {
      cy.get('textarea').type('Cancelado pelo administrador em QA')
      cy.contains('button', /^Cancelar$/).click()
    })
    cy.get('[data-cy="schedule-action-dialog"]').should('not.exist')

    cy.reconcileDb('Spec 04 — Operação de Coletas')
  })
})
