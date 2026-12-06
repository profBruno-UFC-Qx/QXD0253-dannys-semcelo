import type { RecordedIssueInput } from './issue-reporter'

export const QA_PASSWORD = 'Sertao@Teste2026!'

export const QA_ACCOUNTS = {
  admin: 'admin@teste.example',
  volunteer: 'voluntario@teste.example',
  ana: 'ana@teste.example',
  bruno: 'bruno@teste.example',
  noAddress: 'sem-endereco@teste.example',
  inactive: 'inativo@teste.example',
} as const

export interface ApiLoginResult {
  token: string
  usuario: {
    id: string
    nome: string
    email: string
    papel: 'ADMINISTRADOR' | 'VOLUNTARIO' | 'DOADOR'
  }
}

export interface ReconcileResult {
  ok: boolean
  stockMismatches: Array<{ nome: string; quantidade_atual: string; saldo_calculado: string }>
  statusInconsistencies: Array<{ id: string; status: string; status_doacao: string }>
  campaignReceipts: Array<{ titulo: string; nome: string; recebido: string }>
  failedOutbox: Array<{ id: string; kind: string; attempts: number }>
  orphanAddressCount: number
  orphanAddressIds: string[]
  userAuditCount: number
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      loginByApi(email: string, password?: string): Chainable<ApiLoginResult>
      loginSession(email: string, password?: string, sessionTag?: string): Chainable<void>
      visitAs(path: string, email: string, password?: string, sessionTag?: string): Chainable<void>
      recordIssue(issue: Omit<RecordedIssueInput, 'spec' | 'testTitle'> & Partial<Pick<RecordedIssueInput, 'spec' | 'testTitle'>>): Chainable<void>
      reconcileDb(contextLabel?: string, options?: { failOnOrphanAddresses?: boolean }): Chainable<ReconcileResult>
      resetAndSeedDb(): Chainable<void>
      waitForEmailLink(options: { to: string; pathIncludes: string; timeoutMs?: number }): Chainable<string>
      clearEmailLog(): Chainable<void>
    }
  }
}

Cypress.Commands.add('loginByApi', (email: string, password: string = QA_PASSWORD) => {
  return cy
    .request<ApiLoginResult>({
      method: 'POST',
      url: '/auth/login',
      body: { email, senha: password },
      failOnStatusCode: true,
    })
    .then((response) => {
      expect(response.status).to.eq(200)
      expect(response.body.token).to.be.a('string').and.not.be.empty
      return response.body
    })
})

Cypress.Commands.add(
  'loginSession',
  (email: string, password: string = QA_PASSWORD, sessionTag = 'default') => {
    cy.session(
      ['api-session', email, password, sessionTag],
      () => {
        cy.loginByApi(email, password).then((result) => {
          cy.visit('/login')
          cy.window().then((win) => {
            win.localStorage.setItem('conecta-sertao-token', result.token)
          })
        })
      },
      {
        validate() {
          cy.window().then((win) => {
            const token = win.localStorage.getItem('conecta-sertao-token')
            expect(token, 'JWT stored in localStorage').to.be.a('string').and.not.be.empty
            return cy
              .request({
                method: 'GET',
                url: '/auth/me',
                headers: { Authorization: `Bearer ${token}` },
                failOnStatusCode: false,
              })
              .its('status')
              .should('eq', 200)
          })
        },
      },
    )
  },
)

Cypress.Commands.add(
  'visitAs',
  (path: string, email: string, password: string = QA_PASSWORD, sessionTag = 'default') => {
    cy.loginSession(email, password, sessionTag)
    cy.visit(path)
  },
)

Cypress.Commands.add('recordIssue', (issue) => {
  const fullIssue: RecordedIssueInput = {
    ...issue,
    spec: issue.spec ?? Cypress.spec.relative,
    testTitle: issue.testTitle ?? Cypress.currentTest.titlePath.join(' > '),
  }
  cy.task('issues:record', fullIssue, { log: false })
})

Cypress.Commands.add('resetAndSeedDb', () => {
  cy.task('db:resetAndSeed', null, { timeout: 90_000 })
})

Cypress.Commands.add('clearEmailLog', () => {
  cy.task('email:clear', null, { log: false })
})

Cypress.Commands.add(
  'waitForEmailLink',
  (options: { to: string; pathIncludes: string; timeoutMs?: number }) => {
    return cy.task<string>('email:waitForLink', options, {
      timeout: (options.timeoutMs ?? 25_000) + 5_000,
    })
  },
)

Cypress.Commands.add(
  'reconcileDb',
  (contextLabel = 'Reconciliação SQL pós-fluxo', options = {}) => {
    return cy.task<ReconcileResult>('db:reconcile', null, { timeout: 30_000 }).then((result) => {
      if (result.stockMismatches.length > 0) {
        cy.recordIssue({
          signature: `sql-stock-mismatch-${Cypress.spec.name}`,
          severity: 'CRITICO',
          category: 'INTEGRIDADE_DADOS',
          routeOrEndpoint: 'PostgreSQL: item vs movimentacao_estoque',
          summary: `Divergência entre saldo materializado e soma de movimentações (${contextLabel})`,
          expected: 'Zero itens com quantidade_atual diferente de SUM(entradas - saídas).',
          observed: `${result.stockMismatches.length} item(ns) divergente(s).`,
          evidence: JSON.stringify(result.stockMismatches, null, 2),
        })
      }
      if (result.statusInconsistencies.length > 0) {
        cy.recordIssue({
          signature: `sql-status-mismatch-${Cypress.spec.name}`,
          severity: 'CRITICO',
          category: 'INTEGRIDADE_DADOS',
          routeOrEndpoint: 'PostgreSQL: agendamento vs doacao',
          summary: `Inconsistência entre agendamento.status e doacao.status (${contextLabel})`,
          expected: 'Zero registros com estados incoerentes entre agendamento e doação.',
          observed: `${result.statusInconsistencies.length} registro(s) incoerente(s).`,
          evidence: JSON.stringify(result.statusInconsistencies, null, 2),
        })
      }
      if (result.failedOutbox.length > 0) {
        cy.recordIssue({
          signature: `sql-outbox-failed-${Cypress.spec.name}`,
          severity: 'ALTO',
          category: 'INTEGRIDADE_DADOS',
          routeOrEndpoint: 'PostgreSQL: email_outbox',
          summary: `Mensagens falhas definitivamente na fila email_outbox (${contextLabel})`,
          expected: 'Zero mensagens com failed_at preenchido.',
          observed: `${result.failedOutbox.length} mensagem(ns) falha(s).`,
          evidence: JSON.stringify(result.failedOutbox, null, 2),
        })
      }
      if (options.failOnOrphanAddresses && result.orphanAddressCount > 0) {
        cy.recordIssue({
          signature: `sql-orphan-address-${Cypress.spec.name}`,
          severity: 'MEDIO',
          category: 'INTEGRIDADE_DADOS',
          routeOrEndpoint: 'PostgreSQL: endereco (órfãos)',
          summary: `Endereços órfãos sem usuário nem agendamento (${contextLabel})`,
          expected: 'Zero endereços órfãos após edições.',
          observed: `${result.orphanAddressCount} endereço(s) órfão(s).`,
          evidence: JSON.stringify(result.orphanAddressIds),
          suspectedFiles: ['backend/src/repositories/schedule.repository.ts'],
        })
      }

      expect(result.stockMismatches, 'stockMismatches').to.have.length(0)
      expect(result.statusInconsistencies, 'statusInconsistencies').to.have.length(0)
      expect(result.failedOutbox, 'failedOutbox').to.have.length(0)
      return result
    })
  },
)

export {}
