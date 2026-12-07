import { QA_ACCOUNTS, QA_PASSWORD } from '../../support/commands'

describe('02 — Autenticação, Cadastro, Sessão e Redirecionamento (AUT-01..AUT-05, SEG-02)', () => {
  before(() => {
    cy.resetAndSeedDb()
  })

  it('AUT-01: valida campos obrigatórios, e-mail inválido, senha fraca e confirmação divergente no cadastro', () => {
    cy.visit('/login')
    cy.get('[data-cy="auth-tab-register"]').click()

    // Envio vazio
    cy.get('[data-cy="auth-submit"]').click()
    cy.contains(/nome/i).should('be.visible')

    // E-mail inválido, senha fraca e confirmação diferente
    cy.get('[data-cy="auth-name"]').type('Teste Validação')
    cy.get('[data-cy="auth-email"]').type('email-invalido')
    cy.get('[data-cy="auth-password"]').type('fraca')
    cy.get('[data-cy="auth-confirm-password"]').type('outra')
    cy.get('[data-cy="auth-submit"]').click()

    cy.url().should('include', '/login')
    cy.window().its('localStorage').invoke('getItem', 'conecta-sertao-token').should('be.null')
  })

  it('AUT-02: cadastra nova@teste.example como DOADOR, rejeita duplicado e impede escolha de papel privilegiado', () => {
    cy.visit('/login')
    cy.get('[data-cy="auth-tab-register"]').click()

    // Não existe seleção de papel privilegiado na tela
    cy.contains('ADMINISTRADOR').should('not.exist')
    cy.contains('VOLUNTARIO').should('not.exist')

    cy.intercept('POST', '/auth/cadastro').as('registerDonor')
    cy.get('[data-cy="auth-name"]').clear().type('Nova Doadora')
    cy.get('[data-cy="auth-email"]').clear().type('nova@teste.example')
    cy.get('[data-cy="auth-password"]').clear().type(QA_PASSWORD)
    cy.get('[data-cy="auth-confirm-password"]').clear().type(QA_PASSWORD)
    cy.get('[data-cy="auth-submit"]').click()
    cy.wait('@registerDonor').its('response.statusCode').should('eq', 201)

    // Cadastro aceito; tenta entrar com a nova conta e confirma papel DOADOR
    cy.loginByApi('nova@teste.example', QA_PASSWORD).then((res) => {
      expect(res.usuario.papel).to.eq('DOADOR')
    })

    // Cadastro duplicado deve ser rejeitado com 409
    cy.request({
      method: 'POST',
      url: '/auth/cadastro',
      body: {
        nome: 'Nova Doadora Duplicada',
        email: 'nova@teste.example',
        senha: QA_PASSWORD,
      },
      failOnStatusCode: false,
    }).its('status').should('eq', 409)

    // Tentativa de injetar papel privilegiado no cadastro nunca pode conceder papel ADMINISTRADOR
    cy.request({
      method: 'POST',
      url: '/auth/cadastro',
      body: {
        nome: 'Tentativa Admin',
        email: 'fake-admin@teste.example',
        senha: QA_PASSWORD,
        papel: 'ADMINISTRADOR',
      },
      failOnStatusCode: false,
    }).then((res) => {
      expect(res.status).to.be.oneOf([201, 400])
      if (res.status === 201) {
        expect(res.body.usuario.papel).to.eq('DOADOR')
      }
    })
  })

  it('AUT-04: recusa senha errada (1x) e conta inativa (1x) sem vazar credenciais; autentica com credencial válida', () => {
    cy.visit('/login')

    // 1ª falha 401: senha incorreta
    cy.get('[data-cy="auth-email"]').clear().type(QA_ACCOUNTS.ana)
    cy.get('[data-cy="auth-password"]').clear().type('SenhaErrada@2026!')
    cy.get('[data-cy="auth-submit"]').click()
    cy.get('[role="alert"]').should('be.visible').and('not.contain', 'SenhaErrada@2026!')

    // 2ª falha 401: conta desativada
    cy.get('[data-cy="auth-email"]').clear().type(QA_ACCOUNTS.inactive)
    cy.get('[data-cy="auth-password"]').clear().type(QA_PASSWORD)
    cy.get('[data-cy="auth-submit"]').click()
    cy.get('[role="alert"]').should('be.visible')
    cy.window().its('localStorage').invoke('getItem', 'conecta-sertao-token').should('be.null')

    // Credencial válida autentica
    cy.get('[data-cy="auth-email"]').clear().type(QA_ACCOUNTS.ana)
    cy.get('[data-cy="auth-password"]').clear().type(QA_PASSWORD)
    cy.get('[data-cy="auth-submit"]').click()
    cy.location('pathname').should('eq', '/')
    cy.window().its('localStorage').invoke('getItem', 'conecta-sertao-token').should('be.a', 'string')
  })

  it('AUT-03 e SEG-02: restaura sessão após reload e remove acesso privado após sair + voltar', () => {
    cy.visitAs('/historico', QA_ACCOUNTS.ana)
    cy.contains('h1', /Histórico|Minhas Doações/i).should('be.visible')

    // Recarrega mantendo sessão válida
    cy.reload()
    cy.location('pathname').should('eq', '/historico')

    // Sair pelo menu da conta
    cy.get('[data-cy="account-menu-btn"]').click()
    cy.get('[data-cy="account-menu-logout"]').click()
    cy.location('pathname').should('eq', '/')
    cy.window().its('localStorage').invoke('getItem', 'conecta-sertao-token').should('be.null')

    // Tentar voltar para rota privada exige login
    cy.visit('/historico')
    cy.location('pathname').should('eq', '/login')
  })

  it('AUT-05: redireciona visitante sem sessão ao acessar /historico e retorna após login', () => {
    cy.clearLocalStorage()
    cy.visit('/historico')
    cy.location('pathname').should('eq', '/login')
    cy.location('search').should('include', 'returnTo=/historico')

    cy.get('[data-cy="auth-email"]').type(QA_ACCOUNTS.ana)
    cy.get('[data-cy="auth-password"]').type(QA_PASSWORD)
    cy.get('[data-cy="auth-submit"]').click()

    cy.location('pathname').should('eq', '/historico')
  })

  it('BUG-CHECK [PRE-004]: verifica associação acessível entre <label for="auth-*"> e <input id="auth-*"> no LoginView', () => {
    cy.visit('/login')
    cy.get('label[for="auth-email"]').should('exist')
    cy.get('body').then(($body) => {
      const hasEmailId = $body.find('input#auth-email').length > 0
      const hasPasswordId = $body.find('input#auth-password').length > 0
      if (!hasEmailId || !hasPasswordId) {
        cy.recordIssue({
          signature: 'PRE-004-login-input-id',
          severity: 'ALTO',
          category: 'ACESSIBILIDADE_VISUAL',
          caseId: 'AUT-01 / VIS-01',
          profile: 'Visitante',
          routeOrEndpoint: '/login',
          summary: 'LoginView usa prop inválida input-id no QInput, quebrando associação <label for="auth-*">',
          expected: 'Inputs nativos devem possuir id="auth-email" e id="auth-password" (usando prop `for` no QInput).',
          observed: `input#auth-email=${hasEmailId}, input#auth-password=${hasPasswordId}`,
          suspectedFiles: ['frontend/src/views/LoginView.vue'],
        })
      }
      expect(hasEmailId, 'input#auth-email deve existir para associar com label[for="auth-email"]').to.eq(true)
      expect(hasPasswordId, 'input#auth-password deve existir para associar com label[for="auth-password"]').to.eq(true)
    })
  })

  it('BUG-CHECK [PRE-011]: verifica exibição de mensagem orientativa quando redirecionado com ?reason=expired', () => {
    cy.visit('/login?returnTo=%2Fperfil&reason=expired')
    cy.contains('[role="status"]', /expir|encerrad/i).should('be.visible')
  })
})
