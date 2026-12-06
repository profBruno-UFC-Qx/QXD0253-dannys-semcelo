import { QA_ACCOUNTS } from '../../support/commands'
import { formatFortalezaDate } from '../../support/dates'

describe('09 — Contratos de API, Domínio, Idempotência, CORS e Integridade (API-03..API-08)', () => {
  let cestaId = ''
  let arrozId = ''
  let feijaoId = ''
  let saboneteId = ''
  let inactiveItemId = ''
  let categoriaAlimentosId = ''

  before(() => {
    cy.resetAndSeedDb()

    cy.request('/api/campanhas?page=1&limit=50').then((res) => {
      cestaId = (res.body.campanhas as Array<{ id: string; titulo: string }>).find(
        (c) => c.titulo === '[QA] Cesta do Sertão',
      )!.id
    })

    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        url: '/api/itens?page=1&limit=50',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const itens = res.body.itens as Array<{ id: string; nome: string; categoria: { id: string } }>
        const arroz = itens.find((i) => i.nome === 'Arroz [QA]')!
        arrozId = arroz.id
        categoriaAlimentosId = arroz.categoria.id
        feijaoId = itens.find((i) => i.nome === 'Feijão [QA]')!.id
        saboneteId = itens.find((i) => i.nome === 'Sabonete [QA]')!.id
      })

      // Cria um item livre e desativa para testar regras de item inativo
      cy.request({
        method: 'POST',
        url: '/api/admin/itens',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          nome: 'Item Inativo API E2E',
          unidadeMedida: 'unidade',
          categoriaId: categoriaAlimentosId || undefined,
        },
        failOnStatusCode: false,
      })
    })
  })

  it('API-03 e regressão 2cc6063a: POST exige campos completos e itens da campanha; PATCH permite PENDENTE/CONFIRMADO e bloqueia EM_ROTA', () => {
    const tomorrow = formatFortalezaDate(1)
    const dayAfter = formatFortalezaDate(2)

    cy.loginByApi(QA_ACCOUNTS.ana).then(({ token }) => {
      // Sem itens/data/turno/endereço -> 400 (regressão 2cc6063a)
      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}` },
        body: { campanhaId: cestaId },
        failOnStatusCode: false,
      }).its('status').should('eq', 400)

      // Item ativo mas FORA das metas da Cesta do Sertão (Sabonete) -> 400/409 (regressão 2cc6063a)
      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          campanhaId: cestaId,
          dataColeta: tomorrow,
          turno: 'MANHA',
          usarEnderecoPerfil: true,
          itens: [{ itemId: saboneteId, quantidadePrevista: '2' }],
        },
        failOnStatusCode: false,
      }).its('status').should('be.oneOf', [400, 409])

      // Cria agendamento válido e edita via PATCH em PENDENTE (trocando endereço)
      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          campanhaId: cestaId,
          dataColeta: tomorrow,
          turno: 'MANHA',
          usarEnderecoPerfil: true,
          observacoes: '=SUM(A1:A2) Teste Formula CSV',
          itens: [{ itemId: arrozId, quantidadePrevista: '3' }],
        },
      }).then((createRes) => {
        expect(createRes.status).to.eq(201)
        const scheduleId = createRes.body.agendamento.id as string

        cy.request({
          method: 'PATCH',
          url: `/api/agendamentos/${scheduleId}`,
          headers: { Authorization: `Bearer ${token}` },
          body: {
            dataColeta: dayAfter,
            turno: 'TARDE',
            endereco: {
              rua: 'Rua Atualizada PATCH',
              numero: '99',
              bairro: 'Centro',
              cidade: 'Quixadá',
              uf: 'CE',
              cep: '63900000',
            },
          },
        }).then((patchRes) => {
          expect(patchRes.status).to.eq(200)
          expect(patchRes.body.agendamento.turno).to.eq('TARDE')
        })

        // Confirma via voluntário, depois testa cancelamento de CONFIRMADO pela API
        cy.loginByApi(QA_ACCOUNTS.volunteer).then(({ token: volToken }) => {
          cy.request({
            method: 'PATCH',
            url: `/api/agendamentos/${scheduleId}/status`,
            headers: { Authorization: `Bearer ${volToken}` },
            body: { status: 'CONFIRMADO' },
          }).its('status').should('eq', 200)

          // Testa bloqueio em EM_ROTA
          cy.request({
            method: 'PATCH',
            url: `/api/agendamentos/${scheduleId}/status`,
            headers: { Authorization: `Bearer ${volToken}` },
            body: { status: 'EM_ROTA' },
          }).its('status').should('eq', 200)

          cy.request({
            method: 'PATCH',
            url: `/api/agendamentos/${scheduleId}`,
            headers: { Authorization: `Bearer ${token}` },
            body: { observacoes: 'Bloqueado em EM_ROTA' },
            failOnStatusCode: false,
          }).its('status').should('eq', 409)
        })
      })
    })
  })

  it('BUG-CHECK [PRE-014]: verifica se PATCH /api/agendamentos/:id ao trocar endereço deixou snapshot órfão na tabela endereco', () => {
    cy.task<{ orphanAddressCount: number; orphanAddressIds: string[] }>('db:reconcile').then((res) => {
      if (res.orphanAddressCount > 0) {
        cy.recordIssue({
          signature: 'PRE-014-orphan-address-after-schedule-patch',
          severity: 'MEDIO',
          category: 'INTEGRIDADE_DADOS',
          caseId: 'API-03',
          profile: 'Doador',
          routeOrEndpoint: 'PATCH /api/agendamentos/:id',
          summary: 'Trocar endereço de agendamento via PATCH cria novo snapshot e deixa o endereço anterior órfão no PostgreSQL',
          expected: 'Remover snapshot anterior quando não estiver referenciado por nenhum outro usuário ou agendamento.',
          observed: `${res.orphanAddressCount} endereço(s) órfão(s) encontrado(s) após PATCH.`,
          evidence: JSON.stringify(res.orphanAddressIds),
          suspectedFiles: ['backend/src/repositories/schedule.repository.ts'],
        })
      }
      expect(res.orphanAddressCount, 'Não deve restar endereço órfão após edição de agendamento').to.eq(0)
    })
  })

  it('API-04: valida Idempotency-Key (replay sem duplicar, conflito 409 com corpo diferente, 400 chave inválida)', () => {
    const tomorrow = formatFortalezaDate(1)
    const scheduleKey = `e2e-sched-idem-${Date.now()}`
    const movementKey = `e2e-move-idem-${Date.now()}`

    cy.loginByApi(QA_ACCOUNTS.ana).then(({ token }) => {
      const payload = {
        campanhaId: cestaId,
        dataColeta: tomorrow,
        turno: 'MANHA',
        usarEnderecoPerfil: true,
        itens: [{ itemId: arrozId, quantidadePrevista: '2' }],
      }

      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': scheduleKey },
        body: payload,
      }).then((first) => {
        expect(first.status).to.eq(201)

        // Mesmo key + mesmo corpo -> não duplica
        cy.request({
          method: 'POST',
          url: '/api/agendamentos',
          headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': scheduleKey },
          body: payload,
        }).then((second) => {
          expect(second.status).to.be.oneOf([200, 201])
          expect(second.body.agendamento.id).to.eq(first.body.agendamento.id)
        })

        // Mesmo key + corpo diferente -> 409
        cy.request({
          method: 'POST',
          url: '/api/agendamentos',
          headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': scheduleKey },
          body: { ...payload, turno: 'TARDE' },
          failOnStatusCode: false,
        }).its('status').should('eq', 409)
      })

      // Chave inválida -> 400
      cy.request({
        method: 'POST',
        url: '/api/agendamentos',
        headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': 'curta' },
        body: payload,
        failOnStatusCode: false,
      }).its('status').should('eq', 400)
    })

    // Idempotência em movimentação de estoque
    cy.loginByApi(QA_ACCOUNTS.volunteer).then(({ token }) => {
      const moveBody = {
        tipo: 'ENTRADA',
        quantidade: '1',
        ocorridaEm: formatFortalezaDate(0),
        observacao: 'Teste idempotência E2E',
      }
      cy.request({
        method: 'POST',
        url: `/api/itens/${arrozId}/movimentacao`,
        headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': movementKey },
        body: moveBody,
      }).then((first) => {
        expect(first.status).to.eq(201)
        cy.request({
          method: 'POST',
          url: `/api/itens/${arrozId}/movimentacao`,
          headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': movementKey },
          body: moveBody,
        }).then((second) => {
          expect(second.body.movimentacao.id).to.eq(first.body.movimentacao.id)
          expect(second.body.movimentacao.quantidadeAtual).to.eq(first.body.movimentacao.quantidadeAtual)
        })
        cy.request({
          method: 'POST',
          url: `/api/itens/${arrozId}/movimentacao`,
          headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': movementKey },
          body: { ...moveBody, quantidade: '5' },
          failOnStatusCode: false,
        }).its('status').should('eq', 409)
      })
    })
  })

  it('API-05, API-06 e API-07: salto de status ilegal, conferência atômica inválida, If-Match ausente/stale e CSV seguro', () => {
    cy.loginByApi(QA_ACCOUNTS.volunteer).then(({ token }) => {
      // Pega um PENDENTE e tenta saltar para CONCLUIDO -> 409
      cy.request({
        url: '/api/agendamentos?status=PENDENTE&limit=5',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const pendingId = res.body.agendamentos[0].id as string
        cy.request({
          method: 'PATCH',
          url: `/api/agendamentos/${pendingId}/status`,
          headers: { Authorization: `Bearer ${token}` },
          body: { status: 'CONCLUIDO', itens: [{ itemId: arrozId, quantidadeRecebida: '1' }] },
          failOnStatusCode: false,
        }).its('status').should('eq', 409)
      })

      // Pega um COLETADO e testa conferência com item faltando, duplicado e todos zero
      cy.request({
        url: '/api/agendamentos?status=COLETADO&limit=5',
        headers: { Authorization: `Bearer ${token}` },
      }).then((res) => {
        const collected = res.body.agendamentos[0]
        const collectedId = collected.id as string

        // Item faltando -> 400/409
        cy.request({
          method: 'PATCH',
          url: `/api/agendamentos/${collectedId}/status`,
          headers: { Authorization: `Bearer ${token}` },
          body: { status: 'CONCLUIDO', itens: [{ itemId: arrozId, quantidadeRecebida: '2' }] },
          failOnStatusCode: false,
        }).its('status').should('be.oneOf', [400, 409])

        // Todos zero -> 400
        cy.request({
          method: 'PATCH',
          url: `/api/agendamentos/${collectedId}/status`,
          headers: { Authorization: `Bearer ${token}` },
          body: {
            status: 'CONCLUIDO',
            itens: [
              { itemId: arrozId, quantidadeRecebida: '0' },
              { itemId: feijaoId, quantidadeRecebida: '0' },
            ],
          },
          failOnStatusCode: false,
        }).its('status').should('eq', 400)
      })

      // CSV server-side rejeita parâmetros desconhecidos (400) e neutraliza fórmulas
      cy.request({
        url: '/api/agendamentos/relatorio?parametroInvalido=1',
        headers: { Authorization: `Bearer ${token}` },
        failOnStatusCode: false,
      }).its('status').should('eq', 400)

      cy.request({
        url: '/api/agendamentos/relatorio',
        headers: { Authorization: `Bearer ${token}` },
      }).then((csvRes) => {
        expect(csvRes.status).to.eq(200)
        expect(csvRes.headers['cache-control']).to.include('no-store')
        expect(String(csvRes.body)).to.include('ID')
      })
    })

    // API-07: If-Match desatualizado em campanha + paginação inválida
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        method: 'PATCH',
        url: `/api/admin/campanhas/${cestaId}`,
        headers: { Authorization: `Bearer ${token}`, 'If-Match': '"9999"' },
        body: { descricao: 'Versão stale' },
        failOnStatusCode: false,
      }).its('status').should('eq', 409)

      cy.request({
        url: '/api/campanhas?page=0&limit=500',
        failOnStatusCode: false,
      }).its('status').should('eq', 400)
    })
  })

  it('BUG-CHECK [PRE-001]: preflight CORS deve autorizar If-Match e expor ETag / X-Request-Id', () => {
    const apiUrl = String(Cypress.expose('apiUrl') ?? 'http://127.0.0.1:3100')
    const origin = new URL(Cypress.config('baseUrl') as string).origin

    cy.request({
      method: 'OPTIONS',
      url: `${apiUrl}/api/admin/campanhas/${cestaId}`,
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'Authorization, Content-Type, If-Match',
      },
      failOnStatusCode: false,
    }).then((res) => {
      const allowHeaders = String(res.headers['access-control-allow-headers'] ?? '')
      const exposeHeaders = String(res.headers['access-control-expose-headers'] ?? '')
      const hasIfMatch = allowHeaders.toLowerCase().includes('if-match')
      const exposesEtag = exposeHeaders.toLowerCase().includes('etag')

      if (!hasIfMatch || !exposesEtag) {
        cy.recordIssue({
          signature: 'PRE-001-cors-missing-if-match-etag',
          severity: 'ALTO',
          category: 'CONTRATO_API',
          caseId: 'API-07 / CORS',
          profile: 'Administrador',
          routeOrEndpoint: 'OPTIONS /api/admin/campanhas/:id',
          summary: 'CORS omite If-Match em Access-Control-Allow-Headers e não expõe ETag/X-Request-Id',
          expected: 'Access-Control-Allow-Headers incluir If-Match e Access-Control-Expose-Headers incluir ETag e X-Request-Id.',
          observed: `Allow-Headers="${allowHeaders}", Expose-Headers="${exposeHeaders}"`,
          suspectedFiles: ['backend/src/app.ts'],
        })
      }
      expect(hasIfMatch, 'CORS deve incluir If-Match em Access-Control-Allow-Headers').to.eq(true)
      expect(exposesEtag, 'CORS deve expor ETag em Access-Control-Expose-Headers').to.eq(true)
    })
  })

  it('BUG-CHECK [PRE-015]: PUT /api/itens/:id não deve permitir editar item já desativado', () => {
    cy.loginByApi(QA_ACCOUNTS.admin).then(({ token }) => {
      cy.request({
        method: 'POST',
        url: '/api/admin/itens',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          nome: 'Item Para Desativar E2E',
          unidadeMedida: 'unidade',
          categoriaId: categoriaAlimentosId,
        },
      }).then((createRes) => {
        inactiveItemId = createRes.body.item.id as string
        cy.request({
          method: 'DELETE',
          url: `/api/itens/${inactiveItemId}`,
          headers: { Authorization: `Bearer ${token}` },
        }).its('status').should('eq', 204)

        cy.request({
          method: 'PUT',
          url: `/api/itens/${inactiveItemId}`,
          headers: { Authorization: `Bearer ${token}` },
          body: {
            nome: 'Editado Mesmo Desativado',
            unidadeMedida: 'unidade',
            categoriaId: categoriaAlimentosId,
            quantidadeMinima: null,
          },
          failOnStatusCode: false,
        }).then((putRes) => {
          if (putRes.status === 200) {
            cy.recordIssue({
              signature: 'PRE-015-put-inactive-item-allowed',
              severity: 'MEDIO',
              category: 'BUG_FUNCIONAL',
              caseId: 'API-08 / EST-08',
              profile: 'Administrador',
              routeOrEndpoint: `PUT /api/itens/${inactiveItemId}`,
              summary: 'PUT /api/itens/:id permite editar item já desativado (ativo = false)',
              expected: 'Retornar 404 ou 409 impedindo edição de item inativo.',
              observed: `Retornou HTTP ${putRes.status} e atualizou o item inativo.`,
              suspectedFiles: ['backend/src/repositories/catalog.repository.ts'],
            })
          }
          expect(putRes.status, 'Item desativado não deve ser editável via PUT').to.be.oneOf([404, 409])
        })
      })
    })
  })
})
