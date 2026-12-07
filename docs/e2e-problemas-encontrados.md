# Problemas, Bugs e Inconsistências Encontrados na Suíte E2E — Conecta Sertão

> Relatório gerado e atualizado automaticamente pela suíte Cypress em `2026-12-06T23:19:48.071Z`.

## Resumo Executivo

- **Total de registros:** 18 (**0** abertos · **18** corrigidos)
- **Por severidade:** 1 Crítico · 7 Alto · 9 Médio · 1 Baixo
- **Cobertura validada (pós-correções):** 17 specs Cypress · **62/62 testes aprovados** (0 falhos, 0 pulados) · Backend `161/161` unitários · Frontend `167/167` Vitest + ESLint + `vue-tsc` + `vite build`

## Tabela Resumo

| ID | Status | Severidade | Categoria | Caso / Spec | Rota / Endpoint | Resumo |
|---|---|---|---|---|---|---|
| E2E-002 | CORRIGIDO | CRÍTICO | `BUG_FUNCIONAL` | PER-04 (`cypress/e2e/real/10-profile-account-recovery.cy.ts`) | /perfil -> POST /auth/conta/email | Digitar senha atual errada na alteração de e-mail encerrava a sessão e redirecionava o usuário para /login |
| E2E-001 | CORRIGIDO | ALTO | `CONTRATO_API` | API-07 / CORS (`cypress/e2e/real/09-api-domain-contracts.cy.ts`) | OPTIONS /api/admin/campanhas/:id | CORS omitia If-Match em Access-Control-Allow-Headers e não expunha ETag/X-Request-Id/RateLimit |
| E2E-003 | CORRIGIDO | ALTO | `UX_VALIDACAO` | Seção 6 (Conferência) (`cypress/e2e/real/04-collection-operations-e2e.cy.ts`) | /agendamentos -> PATCH /api/agendamentos/:id/status | Conferência de recebimento rejeitava vírgula decimal pt-BR (ex.: "1,5") apesar de inputmode="decimal" |
| E2E-004 | CORRIGIDO | ALTO | `UX_VALIDACAO` | EST-05 (`cypress/e2e/real/05-inventory-catalog.cy.ts`) | /estoque -> PUT /api/itens/:id | Edição e criação de item no estoque rejeitavam vírgula decimal pt-BR em Quantidade mínima ("10,5") |
| E2E-005 | CORRIGIDO | ALTO | `ACESSIBILIDADE_VISUAL` | AUT-01 / VIS-01 (`cypress/e2e/real/02-auth-registration-session.cy.ts`) | /login | LoginView usava prop inválida input-id no QInput (Quasar v2 usa for), quebrando associação <label for="auth-*"> |
| E2E-006 | CORRIGIDO | ALTO | `BUG_FUNCIONAL` | Seção 8 (item 5) (`cypress/e2e/real/06-admin-campaigns-concurrency.cy.ts`) | /admin -> POST /api/itens | Catálogo inline em /admin anunciava vincular item diretamente à campanha na edição, mas não chamava createLinkedCampaignItem (POST /api/itens) |
| E2E-007 | CORRIGIDO | ALTO | `BUG_FUNCIONAL` | RES-01 / PER-01 (`cypress/e2e/mocked/12-resilience-offline-multitab.cy.ts`) | /perfil | ProfileView mantinha formulários vazios editáveis após falha de carga (loadFailed=true), permitindo sobrescrever dados com vazio |
| E2E-008 | CORRIGIDO | ALTO | `BUG_FUNCIONAL` | EST-02 / Seção 11 (Fortaleza) (`cypress/e2e/mocked/11-clock-and-inventory-utc.cy.ts`) | /estoque?acao=movimentar | Data inicial da movimentação usava UTC (toISOString) / fuso do navegador em vez do dia civil de America/Fortaleza |
| E2E-009 | CORRIGIDO | MÉDIO | `BUG_FUNCIONAL` | Seção 6 / Relatório CSV (`cypress/e2e/real/04-collection-operations-e2e.cy.ts`) | /agendamentos & GET /api/agendamentos/relatorio | Tabela de gestão e CSV server-side exportavam quantidades previstas (10 kg / 5 kg) em vez de recebidas (8 kg / 4 kg) para coletas CONCLUIDO |
| E2E-010 | CORRIGIDO | MÉDIO | `BUG_FUNCIONAL` | Seção 8 (item 1) (`cypress/e2e/real/06-admin-campaigns-concurrency.cy.ts`) | /admin -> GET /api/admin/campanhas | Busca e filtro de status em /admin filtravam apenas os 20 registros da página atual, ocultando campanhas da página 2+ |
| E2E-011 | CORRIGIDO | MÉDIO | `UX_VALIDACAO` | ADM-USR-01 (`cypress/e2e/real/07-admin-users-audit.cy.ts`) | /admin/usuarios | Chips de papel em /admin/usuarios exibiam contagem apenas de ativos enquanto listavam ativos + desativados; auto-edição não atualizava nome no drawer |
| E2E-012 | CORRIGIDO | MÉDIO | `BUG_FUNCIONAL` | AUT-03 / SEG-02 (`cypress/e2e/real/02-auth-registration-session.cy.ts`) | /login?reason=expired | LoginView ignorava query param ?reason=expired enviado por main.ts ao expirar sessão |
| E2E-013 | CORRIGIDO | MÉDIO | `UX_VALIDACAO` | PER-02 (`cypress/e2e/real/10-profile-account-recovery.cy.ts`) | /perfil -> PUT /auth/perfil | Perfil aceitava UF inexistente ("ZZ") no frontend e backend, quebrando posterior uso do endereço do perfil no agendamento |
| E2E-014 | CORRIGIDO | MÉDIO | `BUG_FUNCIONAL` | ADM-USR-05 (`cypress/e2e/real/07-admin-users-audit.cy.ts`) | POST /api/admin/usuarios/:id/revogar-sessoes | Revogar sessões ou alterar papel de convidado invalidava o token mas mantinha redefinicaoSenhaPendente=true e mensagens na outbox |
| E2E-015 | CORRIGIDO | MÉDIO | `INTEGRIDADE_DADOS` | API-03 (`cypress/e2e/real/09-api-domain-contracts.cy.ts`) | PATCH /api/agendamentos/:id | Trocar endereço de agendamento via PATCH deixava o snapshot anterior órfão na tabela endereco |
| E2E-016 | CORRIGIDO | MÉDIO | `BUG_FUNCIONAL` | API-08 / EST-08 (`cypress/e2e/real/09-api-domain-contracts.cy.ts`) | PUT /api/itens/:id | PUT /api/itens/:id permitia editar item já desativado (ativo = false) |
| E2E-017 | CORRIGIDO | MÉDIO | `ACESSIBILIDADE_VISUAL` | Seção 6 / EST-08 / VIS-01 (`cypress/e2e/real/04-collection-operations-e2e.cy.ts`) | /agendamentos & /estoque | Modal de conferência mantinha <p role="alert"> vazio no DOM, erro stale/duplicado e sem persistent; InventoryView duplicava alerta ao falhar desativação |
| E2E-018 | CORRIGIDO | BAIXO | `ACESSIBILIDADE_VISUAL` | PER-05 / PER-08 (`cypress/e2e/real/10-profile-account-recovery.cy.ts`) | /confirmar-email | Mensagem de erro de token inválido/expirado em EmailConfirmationView não possuía role="alert" (acessibilidade) |

## Detalhamento dos Problemas

### E2E-002 — Digitar senha atual errada na alteração de e-mail encerrava a sessão e redirecionava o usuário para /login

- **Status:** CORRIGIDO
- **Severidade:** CRÍTICO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** PER-04
- **Spec / Teste:** `cypress/e2e/real/10-profile-account-recovery.cy.ts` — 10 — Perfil, Troca de E-mail e Recuperação de Senha via Outbox Real (PER-01..PER-08) > PER-04 e PER-05: troca de e-mail rejeita senha errada, confirma pelo link do log local, invalida JWT antigo e rejeita reutilização
- **Perfil:** Doadora (Ana)
- **Rota / Endpoint:** `/perfil -> POST /auth/conta/email`
- **Esperado:** Exibir erro de senha incorreta dentro do diálogo mantendo a sessão ativa.
- **Observado:** Na 1ª execução E2E, o 401 retornado por POST /auth/conta/email acionava onUnauthorized em httpFetch, fazendo logout imediato e desmontando o modal. Corrigido em frontend/src/api/account.ts usando fetchWithTimeout.
- **Arquivos relacionados:** `frontend/src/api/account.ts`, `frontend/src/services/http-client.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-001 — CORS omitia If-Match em Access-Control-Allow-Headers e não expunha ETag/X-Request-Id/RateLimit

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `CONTRATO_API`
- **Caso de referência:** API-07 / CORS
- **Spec / Teste:** `cypress/e2e/real/09-api-domain-contracts.cy.ts` — 09 — Contratos de API, Domínio, Idempotência, CORS e Integridade (API-03..API-08) > BUG-CHECK [PRE-001]: preflight CORS deve autorizar If-Match e expor ETag / X-Request-Id
- **Perfil:** Administrador
- **Rota / Endpoint:** `OPTIONS /api/admin/campanhas/:id`
- **Esperado:** Access-Control-Allow-Headers incluir If-Match e Access-Control-Expose-Headers expor ETag, X-Request-Id e RateLimit.
- **Observado:** Na 1ª execução E2E, preflight retornou apenas Authorization, Content-Type, Idempotency-Key sem If-Match e sem Access-Control-Expose-Headers. Corrigido em backend/src/app.ts.
- **Arquivos relacionados:** `backend/src/app.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-003 — Conferência de recebimento rejeitava vírgula decimal pt-BR (ex.: "1,5") apesar de inputmode="decimal"

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `UX_VALIDACAO`
- **Caso de referência:** Seção 6 (Conferência)
- **Spec / Teste:** `cypress/e2e/real/04-collection-operations-e2e.cy.ts` — 04 — Operação Integrada de Coletas, Conferência, Estoque, Metas e CSV (Seção 6) > BUG-CHECK [PRE-002 e PRE-016]: conferência aceita vírgula decimal pt-BR (8,5) e não deixa role="alert" vazio/stale
- **Perfil:** Voluntário
- **Rota / Endpoint:** `/agendamentos -> PATCH /api/agendamentos/:id/status`
- **Esperado:** Normalizar vírgula decimal e espaços antes do envio, de forma consistente com agendamento e estoque.
- **Observado:** Na 1ª execução E2E, valores com vírgula falhavam com 400. Corrigido em frontend/src/views/ScheduleManagementView.vue.
- **Arquivos relacionados:** `frontend/src/views/ScheduleManagementView.vue`
- **Screenshot:** `frontend/cypress/screenshots/real/04-collection-operations-e2e.cy.ts/04 — Operação Integrada de Coletas, Conferência, Estoque, Metas e CSV (Seção 6) -- BUG-CHECK [PRE-002 e PRE-016] conferência aceita vírgula decimal pt-BR (8,5) e não deixa role=alert vaziostale (failed).png`
- **Registrado em:** `2026-12-06T22:39:18.144Z`

### E2E-004 — Edição e criação de item no estoque rejeitavam vírgula decimal pt-BR em Quantidade mínima ("10,5")

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `UX_VALIDACAO`
- **Caso de referência:** EST-05
- **Spec / Teste:** `cypress/e2e/real/05-inventory-catalog.cy.ts` — 05 — Estoque, Movimentações e Catálogo (EST-01..EST-08) > BUG-CHECK [PRE-003]: Admin edita mínimo de item usando vírgula decimal pt-BR (10,5)
- **Perfil:** Administrador
- **Rota / Endpoint:** `/estoque -> PUT /api/itens/:id`
- **Esperado:** Normalizar vírgula para ponto em quantidadeMinima antes de enviar à API.
- **Observado:** Na 1ª execução E2E, o modal permaneceu aberto com erro 400 ao salvar "10,5". Corrigido em frontend/src/views/InventoryView.vue.
- **Arquivos relacionados:** `frontend/src/views/InventoryView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-005 — LoginView usava prop inválida input-id no QInput (Quasar v2 usa for), quebrando associação <label for="auth-*">

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `ACESSIBILIDADE_VISUAL`
- **Caso de referência:** AUT-01 / VIS-01
- **Spec / Teste:** `cypress/e2e/real/02-auth-registration-session.cy.ts` — 02 — Autenticação, Cadastro, Sessão e Redirecionamento (AUT-01..AUT-05, SEG-02) > BUG-CHECK [PRE-004]: verifica associação acessível entre <label for="auth-*"> e <input id="auth-*"> no LoginView
- **Perfil:** Visitante
- **Rota / Endpoint:** `/login`
- **Esperado:** Inputs nativos devem receber id="auth-name", id="auth-email", id="auth-password" e id="auth-confirm-password".
- **Observado:** Na 1ª execução E2E, input#auth-email e input#auth-password não existiam no DOM. Corrigido em frontend/src/views/LoginView.vue.
- **Arquivos relacionados:** `frontend/src/views/LoginView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-006 — Catálogo inline em /admin anunciava vincular item diretamente à campanha na edição, mas não chamava createLinkedCampaignItem (POST /api/itens)

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** Seção 8 (item 5)
- **Spec / Teste:** `cypress/e2e/real/06-admin-campaigns-concurrency.cy.ts` — 06 — Gestão de Campanhas, Metas, Concorrência (If-Match) e Ciclo de Vida (Seção 8) > BUG-CHECK [PRE-005]: cadastro inline de item com meta na edição de campanha deve vincular via POST /api/itens como anunciado na UI
- **Perfil:** Administrador
- **Rota / Endpoint:** `/admin -> POST /api/itens`
- **Esperado:** Ao informar meta no cadastro inline durante edição de campanha, persistir vínculo via POST /api/itens com If-Match e atualizar editVersion.
- **Observado:** Na 1ª execução E2E, a meta se perdia ao sair do editor. Corrigido em frontend/src/views/AdminView.vue.
- **Arquivos relacionados:** `frontend/src/views/AdminView.vue`, `frontend/src/services/campaign-api.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-007 — ProfileView mantinha formulários vazios editáveis após falha de carga (loadFailed=true), permitindo sobrescrever dados com vazio

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** RES-01 / PER-01
- **Spec / Teste:** `cypress/e2e/mocked/12-resilience-offline-multitab.cy.ts` — 12 — Resiliência (Offline, Rede Lenta, Race Conditions) e Sessão Multi-Aba (RES-01, RES-02) > BUG-CHECK [PRE-006]: ProfileView não deve manter formulários vazios habilitados para sobrescrita quando loadProfile() falha
- **Perfil:** Doadora
- **Rota / Endpoint:** `/perfil`
- **Esperado:** Ocultar formulários enquanto loadFailed for verdadeiro, exibindo apenas alerta e Tentar novamente.
- **Observado:** Na 1ª execução E2E, form.profile-form seguia visível abaixo do banner de erro. Corrigido em frontend/src/views/ProfileView.vue.
- **Arquivos relacionados:** `frontend/src/views/ProfileView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-008 — Data inicial da movimentação usava UTC (toISOString) / fuso do navegador em vez do dia civil de America/Fortaleza

- **Status:** CORRIGIDO
- **Severidade:** ALTO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** EST-02 / Seção 11 (Fortaleza)
- **Spec / Teste:** `cypress/e2e/mocked/11-clock-and-inventory-utc.cy.ts` — 11 — Relógio America/Fortaleza e Data Padrão no Estoque (UTC vs Fortaleza) > BUG-CHECK [PRE-007]: data padrão da movimentação às 22:30 Fortaleza (01:30 UTC do dia seguinte) deve ser hoje em Fortaleza, não amanhã UTC
- **Perfil:** Voluntário
- **Rota / Endpoint:** `/estoque?acao=movimentar`
- **Esperado:** Usar Intl.DateTimeFormat com timeZone America/Fortaleza em InventoryView e InventoryMovementForm.
- **Observado:** Divergência após 21h (Fortaleza) em ambientes UTC. Corrigido em frontend/src/views/InventoryView.vue e InventoryMovementForm.vue.
- **Arquivos relacionados:** `frontend/src/views/InventoryView.vue`, `frontend/src/components/inventory/InventoryMovementForm.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-009 — Tabela de gestão e CSV server-side exportavam quantidades previstas (10 kg / 5 kg) em vez de recebidas (8 kg / 4 kg) para coletas CONCLUIDO

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** Seção 6 / Relatório CSV
- **Spec / Teste:** `cypress/e2e/real/04-collection-operations-e2e.cy.ts` — 04 — Operação Integrada de Coletas, Conferência, Estoque, Metas e CSV (Seção 6) > BUG-CHECK [PRE-008]: verifica se tabela de gestão e CSV /api/agendamentos/relatorio exibem quantidades recebidas em CONCLUIDO
- **Perfil:** Voluntário
- **Rota / Endpoint:** `/agendamentos & GET /api/agendamentos/relatorio`
- **Esperado:** Exibir e exportar quantidades efetivamente recebidas quando o agendamento estiver CONCLUIDO.
- **Observado:** Na 1ª execução E2E, tabela e CSV exibiam quantidades previstas. Corrigido em ScheduleManagementView.vue e backend/src/controllers/schedule.controller.ts.
- **Arquivos relacionados:** `frontend/src/views/ScheduleManagementView.vue`, `backend/src/controllers/schedule.controller.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-010 — Busca e filtro de status em /admin filtravam apenas os 20 registros da página atual, ocultando campanhas da página 2+

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** Seção 8 (item 1)
- **Spec / Teste:** `cypress/e2e/real/06-admin-campaigns-concurrency.cy.ts` — 06 — Gestão de Campanhas, Metas, Concorrência (If-Match) e Ciclo de Vida (Seção 8) > BUG-CHECK [PRE-009]: busca no painel /admin deve encontrar campanhas mesmo quando estão na página 2
- **Perfil:** Administrador
- **Rota / Endpoint:** `/admin -> GET /api/admin/campanhas`
- **Esperado:** Suportar filtros status e busca no servidor em GET /api/admin/campanhas e recarregar na busca.
- **Observado:** Na 1ª execução E2E, "[QA] Ativa vencida" (página 2) não aparecia na busca da página 1. Corrigido no backend e em AdminView.vue.
- **Arquivos relacionados:** `backend/src/controllers/campaign.controller.ts`, `backend/src/services/campaign.service.ts`, `backend/src/repositories/campaign.repository.ts`, `frontend/src/views/AdminView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-011 — Chips de papel em /admin/usuarios exibiam contagem apenas de ativos enquanto listavam ativos + desativados; auto-edição não atualizava nome no drawer

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `UX_VALIDACAO`
- **Caso de referência:** ADM-USR-01
- **Spec / Teste:** `cypress/e2e/real/07-admin-users-audit.cy.ts` — 07 — Gestão de Usuários, Convites, Sessões e Auditoria (/admin/usuarios) > BUG-CHECK [PRE-010]: verifica consistência entre contador do chip Doadores e linhas listadas com status TODOS
- **Perfil:** Administrador
- **Rota / Endpoint:** `/admin/usuarios`
- **Esperado:** Selecionar chip de papel alinhar filtro de status para ATIVOS (mantendo filtro manual de Desativados) e sincronizar auth.user.name na auto-edição.
- **Observado:** Na 1ª execução E2E, chip exibia contagem diferente das linhas listadas. Corrigido em frontend/src/views/AdminUsersView.vue.
- **Arquivos relacionados:** `frontend/src/views/AdminUsersView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-012 — LoginView ignorava query param ?reason=expired enviado por main.ts ao expirar sessão

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** AUT-03 / SEG-02
- **Spec / Teste:** `cypress/e2e/real/02-auth-registration-session.cy.ts` — 02 — Autenticação, Cadastro, Sessão e Redirecionamento (AUT-01..AUT-05, SEG-02) > BUG-CHECK [PRE-011]: verifica exibição de mensagem orientativa quando redirecionado com ?reason=expired
- **Perfil:** Visitante
- **Rota / Endpoint:** `/login?reason=expired`
- **Esperado:** Exibir banner explicando que a sessão expirou ou foi encerrada.
- **Observado:** Na 1ª execução E2E, nenhum banner foi exibido. Corrigido em frontend/src/views/LoginView.vue.
- **Arquivos relacionados:** `frontend/src/views/LoginView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-013 — Perfil aceitava UF inexistente ("ZZ") no frontend e backend, quebrando posterior uso do endereço do perfil no agendamento

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `UX_VALIDACAO`
- **Caso de referência:** PER-02
- **Spec / Teste:** `cypress/e2e/real/10-profile-account-recovery.cy.ts` — 10 — Perfil, Troca de E-mail e Recuperação de Senha via Outbox Real (PER-01..PER-08) > PER-01, PER-02 e PER-03: persiste nome, contato, endereço opcional e preferências de notificação; testa UF inválida [PRE-012]
- **Perfil:** Doadora (Ana)
- **Rota / Endpoint:** `/perfil -> PUT /auth/perfil`
- **Esperado:** Validar UF contra as 27 unidades federativas brasileiras no frontend e backend.
- **Observado:** Na 1ª execução E2E, perfil salvou UF="ZZ" com sucesso. Corrigido em ProfileView.vue e backend/src/services/profile.service.ts.
- **Arquivos relacionados:** `frontend/src/views/ProfileView.vue`, `backend/src/services/profile.service.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-014 — Revogar sessões ou alterar papel de convidado invalidava o token mas mantinha redefinicaoSenhaPendente=true e mensagens na outbox

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** ADM-USR-05
- **Spec / Teste:** `cypress/e2e/real/07-admin-users-audit.cy.ts` — 07 — Gestão de Usuários, Convites, Sessões e Auditoria (/admin/usuarios) > BUG-CHECK [PRE-013]: revogar sessões de usuário convidado não deve deixar badge de convite pendente apontando para link já invalidado
- **Perfil:** Administrador
- **Rota / Endpoint:** `POST /api/admin/usuarios/:id/revogar-sessoes`
- **Esperado:** Limpar redefinicaoSenhaPendente e mensagens não enviadas na outbox ao incrementar versaoSessao / desativar conta.
- **Observado:** Inconsistência confirmada e corrigida em backend/src/repositories/admin-user.repository.ts.
- **Arquivos relacionados:** `backend/src/repositories/admin-user.repository.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-015 — Trocar endereço de agendamento via PATCH deixava o snapshot anterior órfão na tabela endereco

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `INTEGRIDADE_DADOS`
- **Caso de referência:** API-03
- **Spec / Teste:** `cypress/e2e/real/09-api-domain-contracts.cy.ts` — 09 — Contratos de API, Domínio, Idempotência, CORS e Integridade (API-03..API-08) > BUG-CHECK [PRE-014]: verifica se PATCH /api/agendamentos/:id ao trocar endereço deixou snapshot órfão na tabela endereco
- **Perfil:** Doador
- **Rota / Endpoint:** `PATCH /api/agendamentos/:id`
- **Esperado:** Excluir snapshot anterior quando não possuir mais referências em usuario ou agendamento.
- **Observado:** Na 1ª execução E2E, reconciliação SQL encontrou 1 endereço órfão após PATCH. Corrigido em backend/src/repositories/schedule.repository.ts.
- **Arquivos relacionados:** `backend/src/repositories/schedule.repository.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-016 — PUT /api/itens/:id permitia editar item já desativado (ativo = false)

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `BUG_FUNCIONAL`
- **Caso de referência:** API-08 / EST-08
- **Spec / Teste:** `cypress/e2e/real/09-api-domain-contracts.cy.ts` — 09 — Contratos de API, Domínio, Idempotência, CORS e Integridade (API-03..API-08) > BUG-CHECK [PRE-015]: PUT /api/itens/:id não deve permitir editar item já desativado
- **Perfil:** Administrador
- **Rota / Endpoint:** `PUT /api/itens/:id`
- **Esperado:** Rejeitar edição de item inativo com 404.
- **Observado:** Na 1ª execução E2E, PUT retornou HTTP 200 em item desativado. Corrigido em backend/src/repositories/catalog.repository.ts.
- **Arquivos relacionados:** `backend/src/repositories/catalog.repository.ts`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-017 — Modal de conferência mantinha <p role="alert"> vazio no DOM, erro stale/duplicado e sem persistent; InventoryView duplicava alerta ao falhar desativação

- **Status:** CORRIGIDO
- **Severidade:** MÉDIO
- **Categoria:** `ACESSIBILIDADE_VISUAL`
- **Caso de referência:** Seção 6 / EST-08 / VIS-01
- **Spec / Teste:** `cypress/e2e/real/04-collection-operations-e2e.cy.ts` — 04 — Operação Integrada de Coletas, Conferência, Estoque, Metas e CSV (Seção 6) > BUG-CHECK [PRE-002 e PRE-016]: conferência aceita vírgula decimal pt-BR (8,5) e não deixa role="alert" vazio/stale
- **Perfil:** Voluntário / Administrador
- **Rota / Endpoint:** `/agendamentos & /estoque`
- **Esperado:** Renderizar alertas apenas com mensagem ativa, limpar erro ao abrir conferência e evitar duplicidade na tela.
- **Observado:** Na 1ª execução E2E, foram detectados role="alert" vazio no modal e 2 banners idênticos em /estoque. Corrigido em ScheduleManagementView.vue e InventoryView.vue.
- **Arquivos relacionados:** `frontend/src/views/ScheduleManagementView.vue`, `frontend/src/views/InventoryView.vue`
- **Registrado em:** `2026-12-06T22:04:00.000Z`

### E2E-018 — Mensagem de erro de token inválido/expirado em EmailConfirmationView não possuía role="alert" (acessibilidade)

- **Status:** CORRIGIDO
- **Severidade:** BAIXO
- **Categoria:** `ACESSIBILIDADE_VISUAL`
- **Caso de referência:** PER-05 / PER-08
- **Spec / Teste:** `cypress/e2e/real/10-profile-account-recovery.cy.ts` — 10 — Perfil, Troca de E-mail e Recuperação de Senha via Outbox Real (PER-01..PER-08) > PER-04 e PER-05
- **Perfil:** Visitante / Doadora
- **Rota / Endpoint:** `/confirmar-email`
- **Esperado:** Exibir mensagem de erro com role="alert" consistente com ResetPasswordView.
- **Observado:** Na execução E2E, parágrafo de erro em /confirmar-email não expunha role="alert". Corrigido em frontend/src/views/EmailConfirmationView.vue.
- **Arquivos relacionados:** `frontend/src/views/EmailConfirmationView.vue`
- **Registrado em:** `2026-12-06T23:00:18.233Z`
