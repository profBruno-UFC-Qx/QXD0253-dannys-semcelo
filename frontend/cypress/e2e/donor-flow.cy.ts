const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111'
const DONOR_ID = '22222222-2222-4222-8222-222222222222'
const ITEM_ARROZ_ID = '33333333-3333-4333-8333-333333333331'
const ITEM_FEIJAO_ID = '33333333-3333-4333-8333-333333333332'
const SCHEDULE_CREATED_ID = '44444444-4444-4444-8444-444444444441'
const SCHEDULE_CONCLUIDO_ID = '44444444-4444-4444-8444-444444444442'
const SCHEDULE_PENDENTE_ID = '44444444-4444-4444-8444-444444444443'
const SCHEDULE_CANCELADO_ID = '44444444-4444-4444-8444-444444444444'
const SCHEDULE_RECUSADO_ID = '44444444-4444-4444-8444-444444444445'

function formatOffsetDate(daysOffset: number): string {
  const now = new Date()
  const base = new Date(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now) + 'T12:00:00Z',
  )
  base.setUTCDate(base.getUTCDate() + daysOffset)
  return base.toISOString().slice(0, 10)
}

const YESTERDAY = formatOffsetDate(-1)
const TOMORROW = formatOffsetDate(1)
const CAMPAIGN_START = formatOffsetDate(-10)
const CAMPAIGN_END = formatOffsetDate(30)
const AFTER_DEADLINE = formatOffsetDate(35)

const campaignDetailResponse = {
  campanha: {
    id: CAMPAIGN_ID,
    titulo: '[QA] Cesta do Sertão',
    descricao: 'Arrecadação solidária para famílias de Quixadá.',
    fotoUrl: null,
    inicioEm: CAMPAIGN_START,
    encerraEm: CAMPAIGN_END,
    status: 'ATIVA',
    criadoEm: '2026-11-01T10:00:00.000Z',
    itens: [
      {
        itemId: ITEM_ARROZ_ID,
        nome: 'Arroz',
        unidadeMedida: 'kg',
        quantidadeMeta: '100',
        quantidadeRecebida: '24',
        percentual: 24,
      },
      {
        itemId: ITEM_FEIJAO_ID,
        nome: 'Feijão',
        unidadeMedida: 'kg',
        quantidadeMeta: '100',
        quantidadeRecebida: '24',
        percentual: 24,
      },
    ],
  },
}

const donorProfileWithAddress = {
  perfil: {
    telefone: '88999990000',
    notificacoesAtivas: true,
    preferenciasNotificacao: ['ALIMENTOS'],
    endereco: {
      rua: 'Rua Epitácio Pessoa',
      numero: '123',
      complemento: 'Apt 4B',
      bairro: 'Centro',
      cidade: 'Quixadá',
      uf: 'CE',
      cep: '63900000',
      pontoReferencia: 'Praça da Matriz',
    },
  },
}

const donorProfileWithoutAddress = {
  perfil: {
    telefone: null,
    notificacoesAtivas: true,
    preferenciasNotificacao: [],
    endereco: null,
  },
}

function makeScheduleRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: SCHEDULE_PENDENTE_ID,
    doacaoId: '55555555-5555-4555-8555-555555555551',
    campanhaId: CAMPAIGN_ID,
    doadorId: DONOR_ID,
    doador: {
      id: DONOR_ID,
      nome: 'Ana Doadora',
      email: 'ana@teste.example',
      telefone: '88999990000',
    },
    campanha: {
      id: CAMPAIGN_ID,
      titulo: '[QA] Cesta do Sertão',
    },
    status: 'PENDENTE',
    dataColeta: TOMORROW,
    turno: 'MANHA',
    observacoes: 'E2E manual',
    endereco: {
      rua: 'Rua Epitácio Pessoa',
      numero: '123',
      complemento: 'Apt 4B',
      bairro: 'Centro',
      cidade: 'Quixadá',
      uf: 'CE',
      cep: '63900000',
      pontoReferencia: 'Praça da Matriz',
    },
    itens: [
      {
        itemId: ITEM_ARROZ_ID,
        nome: 'Arroz',
        unidadeMedida: 'kg',
        quantidadePrevista: '10',
        quantidadeRecebida: '0',
      },
      {
        itemId: ITEM_FEIJAO_ID,
        nome: 'Feijão',
        unidadeMedida: 'kg',
        quantidadePrevista: '5',
        quantidadeRecebida: '0',
      },
    ],
    criadoEm: '2026-12-06T12:00:00.000Z',
    ...overrides,
  }
}

function loginAsDonor(profileResponse: object = donorProfileWithAddress) {
  cy.intercept('GET', '/auth/me', {
    statusCode: 200,
    body: { usuario: { id: DONOR_ID, nome: 'Ana Doadora', papel: 'DOADOR' } },
  }).as('authMe')
  cy.intercept('GET', '/auth/conta', {
    statusCode: 200,
    body: { conta: { nome: 'Ana Doadora', email: 'ana@teste.example', emailPendente: null } },
  }).as('getAccount')
  cy.intercept('GET', '/auth/perfil', {
    statusCode: 200,
    body: profileResponse,
  }).as('getProfile')
}

describe('Fluxo E2E do Doador — Mural, Agendamento, Histórico e Comprovante', () => {
  it('navega pelo mural usando a paginação padronizada e acessa o formulário de agendamento', () => {
    loginAsDonor()
    cy.intercept('GET', '/api/categorias', {
      statusCode: 200,
      body: { categorias: [{ id: '99999999-9999-4999-8999-999999999991', nome: 'Alimentos' }] },
    }).as('getCategories')
    cy.intercept('GET', '/api/campanhas?*', (req) => {
      const url = new URL(req.url)
      const page = Number(url.searchParams.get('page') ?? '1')
      req.reply({
        statusCode: 200,
        body: {
          campanhas: [
            {
              id: CAMPAIGN_ID,
              titulo: page === 1 ? '[QA] Cesta do Sertão' : '[QA] Campanha Página 2',
              descricao: 'Arrecadação solidária em Quixadá.',
              fotoUrl: null,
              inicioEm: CAMPAIGN_START,
              encerraEm: CAMPAIGN_END,
              status: 'ATIVA',
              criadoEm: '2026-11-01T10:00:00.000Z',
              progressoMedio: 24,
            },
          ],
          pagina: page,
          limite: 20,
          total: 25,
          totalPaginas: 2,
        },
      })
    }).as('listCampaigns')
    cy.intercept('GET', `/api/campanhas/${CAMPAIGN_ID}`, {
      statusCode: 200,
      body: campaignDetailResponse,
    }).as('campaignDetail')

    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-e2e')
      },
    })
    cy.wait('@listCampaigns')
    cy.contains('[QA] Cesta do Sertão').should('be.visible')

    cy.get('nav[aria-label="Paginação das campanhas"]').within(() => {
      cy.get('button[aria-label="Página 2"]').click()
    })
    cy.wait('@listCampaigns')
    cy.contains('[QA] Campanha Página 2').should('be.visible')

    cy.get('nav[aria-label="Paginação das campanhas"]').within(() => {
      cy.get('button[aria-label="Página 1"]').click()
    })
    cy.wait('@listCampaigns')
    cy.contains('[QA] Cesta do Sertão').click()
    cy.wait('@campaignDetail')
    cy.contains('Quero Doar / Agendar Coleta').click()
    cy.url().should('include', `/campanhas/${CAMPAIGN_ID}/agendar`)
  })

  it('valida todas as regras do formulário de agendamento sem bloqueio silencioso do navegador (DOA-05 e DOA-06)', () => {
    loginAsDonor(donorProfileWithoutAddress)
    cy.intercept('GET', `/api/campanhas/${CAMPAIGN_ID}`, {
      statusCode: 200,
      body: campaignDetailResponse,
    }).as('campaignDetail')
    cy.intercept('POST', '/api/agendamentos', {
      statusCode: 201,
      body: { agendamento: makeScheduleRecord({ id: SCHEDULE_CREATED_ID }) },
    }).as('createSchedule')

    cy.visit(`/campanhas/${CAMPAIGN_ID}/agendar`, {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-e2e')
      },
    })
    cy.wait(['@authMe', '@campaignDetail', '@getProfile'])

    // Sem endereço no perfil: inicia em "Novo endereço"
    cy.get('[data-cy="address-mode-new"]').should('have.attr', 'aria-pressed', 'true')

    // Ao alternar para "Usar meu endereço", exibe aviso e bloqueia envio
    cy.get('[data-cy="address-mode-profile"]').click()
    cy.get('[data-cy="missing-profile-address"]').should('be.visible')

    // Remove todos os itens e tenta enviar
    cy.get('[data-cy="remove-item-0"]').click()
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Selecione ao menos um item para doar.').should('be.visible')

    // Adiciona item e testa quantidade inválida (0 e 4 casas decimais)
    cy.get('[data-cy="add-item-btn"]').click()
    cy.get('#schedule-qty-0').clear().type('0')
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Informe quantidades positivas com até 3 casas decimais.').should('be.visible')

    cy.get('#schedule-qty-0').clear().type('1,2345')
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Informe quantidades positivas com até 3 casas decimais.').should('be.visible')

    // Zero à esquerda ("05") deve ser aceito e normalizado
    cy.get('#schedule-qty-0').clear().type('05')

    // Testa data anterior a hoje (ontem) — não pode ser engolida pelo HTML5
    cy.get('#schedule-date').clear().type(YESTERDAY)
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('A data de coleta não pode ser anterior a hoje.').should('be.visible')

    // Testa data após o encerramento da campanha
    cy.get('#schedule-date').clear().type(AFTER_DEADLINE)
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('A data de coleta não pode ultrapassar o encerramento da campanha.').should('be.visible')

    // Volta para novo endereço e valida erros individuais de endereço (UF inválida e CEP incompleto)
    cy.get('[data-cy="address-mode-new"]').click()
    cy.get('#addr-state').clear().type('ZZ')
    cy.get('#addr-zip').clear().type('63900')
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Informe a rua ou logradouro.').should('be.visible')
    cy.contains('Informe uma UF válida (ex.: CE).').should('be.visible')
    cy.contains('Informe um CEP válido com 8 dígitos.').should('be.visible')
    cy.contains('Selecione um turno para a coleta.').should('be.visible')

    // Corrige todos os campos e envia com sucesso
    cy.get('#addr-street').type('Rua da Solidariedade')
    cy.get('#addr-number').type('456')
    cy.get('#addr-district').type('Planalto')
    cy.get('#addr-city').type('Quixadá')
    cy.get('#addr-state').clear().type('ce')
    cy.get('#addr-zip').clear().type('63900000')
    cy.get('#schedule-date').clear().type(TOMORROW)
    cy.get('[data-cy="shift-tarde"]').click()
    cy.get('[data-cy="submit-schedule"]').click()

    cy.wait('@createSchedule').then((interception) => {
      expect(interception.request.body.itens[0].quantidadePrevista).to.eq('5')
      expect(interception.request.body.usarEnderecoPerfil).to.eq(false)
      expect(interception.request.body.endereco.uf).to.eq('CE')
      expect(interception.request.body.endereco.cep).to.eq('63900000')
    })

    cy.contains('Agendamento registrado com sucesso!').should('be.visible')
    cy.get('[data-cy="confirmation-protocol"]').should('contain', SCHEDULE_CREATED_ID)
  })

  it('conclui agendamento com endereço do perfil, exibe protocolo e baixa PDF do agendamento (DOA-01)', () => {
    loginAsDonor(donorProfileWithAddress)
    cy.intercept('GET', `/api/campanhas/${CAMPAIGN_ID}`, {
      statusCode: 200,
      body: campaignDetailResponse,
    }).as('campaignDetail')
    cy.intercept('POST', '/api/agendamentos', {
      statusCode: 201,
      body: {
        agendamento: makeScheduleRecord({
          id: SCHEDULE_CREATED_ID,
          observacoes: 'E2E manual',
        }),
      },
    }).as('createSchedule')

    cy.visit(`/campanhas/${CAMPAIGN_ID}/agendar`, {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-e2e')
      },
    })
    cy.wait(['@authMe', '@campaignDetail', '@getProfile'])

    // Preview estruturado do endereço do perfil
    cy.get('[data-cy="profile-address-preview"]').should('contain', 'Rua Epitácio Pessoa, 123')
    cy.get('[data-cy="profile-address-preview"]').should('contain', 'CEP: 63900-000')

    // Arroz 10 e Feijão 5
    cy.get('#schedule-qty-0').clear().type('10')
    cy.get('[data-cy="add-item-btn"]').click()
    cy.get('#schedule-qty-1').clear().type('5')

    cy.get('#schedule-date').clear().type(TOMORROW)
    cy.get('[data-cy="shift-manha"]').click()
    cy.get('#schedule-notes').type('E2E manual')
    cy.get('[data-cy="submit-schedule"]').click()

    cy.wait('@createSchedule').then((interception) => {
      expect(interception.request.body.usarEnderecoPerfil).to.eq(true)
      expect(interception.request.body.turno).to.eq('MANHA')
      expect(interception.request.body.observacoes).to.eq('E2E manual')
      expect(interception.request.body.itens).to.have.length(2)
    })

    // Confirmação alinhada ao protótipo com protocolo, observações e download de PDF
    cy.contains('Agendamento registrado com sucesso!').should('be.visible')
    cy.get('[data-cy="confirmation-protocol"]').should('contain', SCHEDULE_CREATED_ID)
    cy.contains('Resumo da Solicitação').should('be.visible')
    cy.contains('E2E manual').should('be.visible')

    cy.get('[data-cy="download-schedule-receipt"]').click()
    cy.contains('Comprovante baixado!').should('be.visible')
    cy.readFile('cypress/downloads/comprovante-agendamento-44444444.pdf', 'binary')
      .should('include', '%PDF-1.4')
      .and('include', '%%EOF')
  })

  it('acompanha histórico com filtros completos, paginação padrão, cancelamento com confirmação e comprovante com download PDF (DOA-02, DOA-03 e DOA-04)', () => {
    loginAsDonor(donorProfileWithAddress)

    const pendenteRecord = makeScheduleRecord({
      id: SCHEDULE_PENDENTE_ID,
      status: 'PENDENTE',
    })
    const concluidoRecord = makeScheduleRecord({
      id: SCHEDULE_CONCLUIDO_ID,
      status: 'CONCLUIDO',
      itens: [
        {
          itemId: ITEM_ARROZ_ID,
          nome: 'Arroz',
          unidadeMedida: 'kg',
          quantidadePrevista: '10',
          quantidadeRecebida: '8',
        },
        {
          itemId: ITEM_FEIJAO_ID,
          nome: 'Feijão',
          unidadeMedida: 'kg',
          quantidadePrevista: '5',
          quantidadeRecebida: '4',
        },
      ],
    })
    const canceladoRecord = makeScheduleRecord({
      id: SCHEDULE_CANCELADO_ID,
      status: 'CANCELADO',
    })
    const recusadoRecord = makeScheduleRecord({
      id: SCHEDULE_RECUSADO_ID,
      status: 'RECUSADO',
    })

    cy.intercept('GET', '/api/agendamentos?*', (req) => {
      const url = new URL(req.url)
      const status = url.searchParams.get('status')
      const page = Number(url.searchParams.get('page') ?? '1')

      if (status === 'CONCLUIDO') {
        req.reply({
          statusCode: 200,
          body: {
            agendamentos: [concluidoRecord],
            pagina: 1,
            limite: 20,
            total: 1,
            totalPaginas: 1,
          },
        })
        return
      }
      if (status === 'RECUSADO') {
        req.reply({
          statusCode: 200,
          body: {
            agendamentos: [recusadoRecord],
            pagina: 1,
            limite: 20,
            total: 1,
            totalPaginas: 1,
          },
        })
        return
      }

      req.reply({
        statusCode: 200,
        body: {
          agendamentos:
            page === 1
              ? [pendenteRecord, concluidoRecord, canceladoRecord]
              : [recusadoRecord],
          pagina: page,
          limite: 20,
          total: 21,
          totalPaginas: 2,
        },
      })
    }).as('listHistory')

    cy.intercept('DELETE', `/api/agendamentos/${SCHEDULE_PENDENTE_ID}`, {
      statusCode: 200,
      body: {
        agendamento: {
          ...pendenteRecord,
          status: 'CANCELADO',
        },
      },
    }).as('cancelSchedule')

    cy.visit('/historico', {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-e2e')
      },
    })
    cy.wait(['@authMe', '@listHistory'])

    // Resumo e paginação padronizada (mesmo componente do Mural)
    cy.get('[data-cy="history-results-summary"]')
      .should('contain', '21 registros')
      .and('contain', 'Página 1 de 2')
    cy.get('nav[aria-label="Paginação do histórico de doações"]').within(() => {
      cy.get('button[aria-label="Página 1"]').should('have.attr', 'aria-current', 'page')
      cy.get('button[aria-label="Página 2"]').click()
    })
    cy.wait('@listHistory')
    cy.get('[data-cy="history-results-summary"]').should('contain', 'Página 2 de 2')
    cy.get('nav[aria-label="Paginação do histórico de doações"]').within(() => {
      cy.get('button[aria-label="Página 1"]').click()
    })
    cy.wait('@listHistory')

    // Card concluído exibe quantidades efetivamente recebidas (8 kg e 4 kg, não 10 e 5)
    cy.get('[data-cy="history-card-CONCLUIDO"]')
      .should('contain', '8 kg de Arroz, 4 kg de Feijão')
      .and('contain', 'Ver Comprovante')

    // Cancelamento exige confirmação no diálogo antes de disparar DELETE
    cy.get('[data-cy="history-card-PENDENTE"] [data-cy="cancel-schedule-btn"]').click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('be.visible')
    cy.get('[data-cy="cancel-dialog-back"]').click()
    cy.get('[data-cy="cancel-confirm-dialog"]').should('not.exist')

    cy.get('[data-cy="history-card-PENDENTE"] [data-cy="cancel-schedule-btn"]').click()
    cy.get('[data-cy="cancel-dialog-confirm"]').click()
    cy.wait('@cancelSchedule')
    cy.get('[data-cy="history-card-PENDENTE"]').should('not.exist')

    // Filtros dedicados para Concluído e Recusado
    cy.get('[data-cy="history-filter-RECUSADO"]').click()
    cy.wait('@listHistory')
    cy.get('[data-cy="history-card-RECUSADO"]').should('contain', 'Sem comprovante')

    cy.get('[data-cy="history-filter-CONCLUIDO"]').click()
    cy.wait('@listHistory')

    // Modal do comprovante (alinhado ao protótipo) + download real em PDF
    cy.get('[data-cy="history-card-CONCLUIDO"] [data-cy="open-receipt-btn"]').click()
    cy.get('[data-cy="receipt-modal"]').should('be.visible')
    cy.get('[data-cy="receipt-donor-name"]').should('contain', 'Ana Doadora')
    cy.get('[data-cy="receipt-status"]').should('contain', 'Recebido')
    cy.get('[data-cy="receipt-items"]')
      .should('contain', '8 kg')
      .and('contain', 'previsto: 10 kg')
      .and('contain', '4 kg')
      .and('contain', 'previsto: 5 kg')
    cy.get('[data-cy="receipt-hash"]').should('contain', SCHEDULE_CONCLUIDO_ID)

    cy.get('[data-cy="download-donation-receipt"]').click()
    cy.contains('Baixado com sucesso!').should('be.visible')
    cy.readFile('cypress/downloads/comprovante-doacao-44444444.pdf', 'binary')
      .should('include', '%PDF-1.4')
      .and('include', '%%EOF')

    cy.get('[data-cy="receipt-close-btn"]').click()
    cy.get('[data-cy="receipt-modal"]').should('not.exist')
  })

  it('bloqueia períodos já encerrados no dia atual e renderiza corretamente o ícone do turno Tarde sem sobreposição', () => {
    // Fixa relógio em 15:55 horário de Fortaleza (18:55 UTC): Manhã encerrada, Tarde aberta
    const fixedAfternoon = new Date('2026-12-06T18:55:00.000Z').getTime()
    cy.clock(fixedAfternoon, ['Date'])

    loginAsDonor(donorProfileWithAddress)
    cy.intercept('GET', `/api/campanhas/${CAMPAIGN_ID}`, {
      statusCode: 200,
      body: {
        campanha: {
          ...campaignDetailResponse.campanha,
          inicioEm: '2026-12-01',
          encerraEm: '2026-12-31',
        },
      },
    }).as('campaignDetail')

    cy.visit(`/campanhas/${CAMPAIGN_ID}/agendar`, {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-e2e')
      },
    })
    cy.wait(['@authMe', '@campaignDetail', '@getProfile'])

    // Seleciona hoje (2026-12-06): Manhã deve ficar desabilitada e Tarde habilitada
    cy.get('#schedule-date').clear().type('2026-12-06')
    cy.get('[data-cy="shift-manha"]').should('be.disabled').and('contain', 'encerrado')
    cy.get('[data-cy="shift-tarde"]').should('not.be.disabled')

    // Verifica que o ícone de Tarde usa ligatura válida (wb_twilight), sem overflow nem sobreposição ao texto "Tarde"
    cy.get('[data-cy="shift-tarde"]').then(($btn) => {
      const iconEl = $btn.children('.q-icon')[0]
      const labelEl = $btn.children('span')[0]
      expect(iconEl.textContent?.trim()).to.eq('wb_twilight')
      expect(labelEl.textContent?.trim()).to.contain('Tarde')
      const iconRect = iconEl.getBoundingClientRect()
      const labelRect = labelEl.getBoundingClientRect()
      expect(iconEl.scrollWidth).to.be.at.most(24)
      expect(iconRect.width).to.be.at.most(24)
      expect(iconRect.right).to.be.at.most(labelRect.left)
    })

    // Avança para 17:30 Fortaleza (20:30 UTC) e valida bloqueio de ambos os turnos para hoje
    cy.tick(95 * 60 * 1000)
    cy.get('#schedule-date').clear().type('2026-12-06')
    cy.get('[data-cy="shift-manha"]').should('be.disabled')
    cy.get('[data-cy="shift-tarde"]').should('be.disabled')
    cy.get('[data-cy="submit-schedule"]').click()
    cy.contains('Os horários de coleta de hoje já foram encerrados.').should('be.visible')
  })
})
