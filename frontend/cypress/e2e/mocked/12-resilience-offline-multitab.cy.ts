describe('12 — Resiliência (Offline, Rede Lenta, Race Conditions) e Sessão Multi-Aba (RES-01, RES-02)', () => {
  it('RES-01: mural e /sobre tratam falha de rede com fallback amigável e recuperação via Tentar novamente', () => {
    let failFirst = true
    cy.intercept('GET', '/api/categorias', { categorias: [] })
    cy.intercept('GET', '/api/campanhas?*', (req) => {
      if (failFirst) {
        failFirst = false
        req.reply({ forceNetworkError: true })
        return
      }
      req.reply({
        statusCode: 200,
        body: {
          campanhas: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              titulo: '[QA] Recuperada Após Erro',
              descricao: 'Recuperação limpa',
              fotoUrl: null,
              inicioEm: '2026-11-01',
              encerraEm: '2027-01-01',
              status: 'ATIVA',
              criadoEm: '2026-11-01T10:00:00Z',
              progressoMedio: 50,
            },
          ],
          pagina: 1,
          limite: 20,
          total: 1,
          totalPaginas: 1,
        },
      })
    }).as('mural')

    cy.visit('/')
    cy.wait('@mural')
    cy.get('[role="alert"]').should('be.visible')
    cy.contains('button', 'Tentar novamente').click()
    cy.wait('@mural')
    cy.contains('[QA] Recuperada Após Erro').should('be.visible')

    // /sobre com API fora do ar mantém conteúdo institucional acessível e exibe fallback
    cy.intercept('GET', '/api/campanhas?*', { forceNetworkError: true })
    cy.intercept('GET', '/api/categorias', { forceNetworkError: true })
    cy.visit('/sobre')
    cy.contains('Instituto Conecta Sertão').should('be.visible')
    cy.contains('Os indicadores ao vivo estão temporariamente indisponíveis.').should('be.visible')
  })

  it('BUG-CHECK [PRE-006]: ProfileView não deve manter formulários vazios habilitados para sobrescrita quando loadProfile() falha', () => {
    cy.intercept('GET', '/auth/me', {
      statusCode: 200,
      body: { usuario: { id: '22222222-2222-4222-8222-222222222222', nome: 'Ana', papel: 'DOADOR' } },
    })
    cy.intercept('GET', '/auth/conta', { statusCode: 500, body: { erro: 'Falha temporária' } })
    cy.intercept('GET', '/auth/perfil', { statusCode: 500, body: { erro: 'Falha temporária' } })

    cy.visit('/perfil', {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'token-profile-err')
      },
    })

    cy.get('[role="alert"]').should('be.visible')
    cy.get('body').then(($body) => {
      const formExposedWhileFailed = $body.find('form.profile-form').length > 0
      if (formExposedWhileFailed) {
        cy.recordIssue({
          signature: 'PRE-006-profile-form-exposed-on-load-error',
          severity: 'ALTO',
          category: 'BUG_FUNCIONAL',
          caseId: 'RES-01 / PER-01',
          profile: 'Doadora',
          routeOrEndpoint: '/perfil',
          summary: 'ProfileView mantém formulários vazios editáveis após falha de carga (loadFailed=true), permitindo sobrescrever dados existentes com vazio',
          expected: 'Ocultar ou desabilitar formulários de edição enquanto loadFailed for verdadeiro, exibindo apenas o estado de erro + Tentar novamente.',
          observed: 'Formulário form.profile-form permaneceu renderizado e habilitado abaixo do banner de erro.',
          suspectedFiles: ['frontend/src/views/ProfileView.vue'],
        })
      }
      expect(formExposedWhileFailed, 'Formulário de perfil não deve ficar exposto para salvar vazio quando loadProfile falha').to.eq(false)
    })
  })

  it('RES-02: troca rápida de filtros no mural descarta resposta atrasada e exibe resultado do filtro mais recente', () => {
    cy.intercept('GET', '/api/categorias', {
      categorias: [
        { id: 'cat-1', nome: 'Alimentos' },
        { id: 'cat-2', nome: 'Higiene' },
      ],
    })
    cy.intercept('GET', '/api/campanhas?*', (req) => {
      const url = new URL(req.url)
      const cat = url.searchParams.get('categoriaId')
      if (cat === 'cat-1') {
        req.reply({
          delay: 900,
          statusCode: 200,
          body: {
            campanhas: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                titulo: 'Campanha Alimentos Lenta',
                descricao: 'Desc',
                fotoUrl: null,
                inicioEm: '2026-11-01',
                encerraEm: '2027-01-01',
                status: 'ATIVA',
                criadoEm: '2026-11-01T10:00:00Z',
                progressoMedio: 10,
              },
            ],
            pagina: 1,
            limite: 20,
            total: 1,
            totalPaginas: 1,
          },
        })
        return
      }
      req.reply({
        delay: 50,
        statusCode: 200,
        body: {
          campanhas: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              titulo: 'Campanha Higiene Atual',
              descricao: 'Desc',
              fotoUrl: null,
              inicioEm: '2026-11-01',
              encerraEm: '2027-01-01',
              status: 'ATIVA',
              criadoEm: '2026-11-01T10:00:00Z',
              progressoMedio: 20,
            },
          ],
          pagina: 1,
          limite: 20,
          total: 1,
          totalPaginas: 1,
        },
      })
    })

    cy.visit('/')
    cy.get('[data-cy="category-filter-Alimentos"]').click()
    cy.get('[data-cy="category-filter-Higiene"]').click()

    // Mesmo após o delay da requisição antiga (900ms), o resultado final deve ser Higiene
    cy.wait(1100)
    cy.contains('Campanha Higiene Atual').should('be.visible')
    cy.contains('Campanha Alimentos Lenta').should('not.exist')
  })

  it('regressão multi-aba: troca de sessão ignora 401 atrasado em /estoque sem erro de parse (contrato page/limit)', () => {
    cy.intercept('GET', '/auth/me', (req) => {
      req.reply({
        usuario: {
          id: req.headers.authorization === 'Bearer old' ? 'old-id' : 'new-id',
          nome: 'Voluntário',
          papel: 'VOLUNTARIO',
        },
      })
    })
    cy.intercept('GET', '/api/categorias', { categorias: [] })
    cy.intercept('GET', '/api/itens?*', (req) => {
      if (req.headers.authorization === 'Bearer old') {
        req.reply({ statusCode: 401, delay: 900, body: { erro: 'Token expirado' } })
      } else {
        req.reply({
          statusCode: 200,
          body: { itens: [], page: 1, limit: 20, total: 0, totalPaginas: 0 },
        })
      }
    }).as('stock')

    cy.visit('/estoque', {
      onBeforeLoad(win) {
        win.localStorage.setItem('conecta-sertao-token', 'old')
      },
    })
    cy.contains('Inventário de Estoque').should('be.visible')

    cy.window().then((win) => {
      win.localStorage.setItem('conecta-sertao-token', 'new')
      win.dispatchEvent(
        new win.StorageEvent('storage', {
          key: 'conecta-sertao-token',
          oldValue: 'old',
          newValue: 'new',
          storageArea: win.localStorage,
        }),
      )
    })

    cy.wait('@stock')
    cy.wait('@stock')
    cy.location('pathname').should('eq', '/estoque')
    cy.get('[role="alert"]').should('not.exist')
  })
})
