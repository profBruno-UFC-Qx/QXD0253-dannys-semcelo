import { QA_ACCOUNTS } from '../../support/commands'

describe('99 — Rate Limiting de Login (API-09 — Executado Isoladamente por Último)', () => {
  it('API-09: bloqueia com HTTP 429 e headers RateLimit após exceder 5 falhas 401 em /auth/login', () => {
    const statuses: number[] = []
    let blockedHeaders: Record<string, string | string[]> = {}

    // Envia até 7 tentativas inválidas (como o limite é 5 em 15 min, garante atingir 429)
    Cypress._.times(7, () => {
      cy.request({
        method: 'POST',
        url: '/auth/login',
        body: { email: QA_ACCOUNTS.ana, senha: 'SenhaErradaRateLimit@2026!' },
        failOnStatusCode: false,
      }).then((res) => {
        statuses.push(res.status)
        if (res.status === 429) {
          blockedHeaders = res.headers
        }
      })
    })

    cy.then(() => {
      expect(statuses, 'Deve conter bloqueio 429 após 5 falhas 401').to.include(429)
      const headerNames = Object.keys(blockedHeaders).map((h) => h.toLowerCase())
      expect(
        headerNames.some((h) => h.includes('ratelimit')),
        'Resposta 429 deve incluir headers standard RateLimit (draft-8)',
      ).to.eq(true)
    })
  })
})
