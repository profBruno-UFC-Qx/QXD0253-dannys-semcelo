# Critérios de aceite — Proteção de rotas por autenticação e papel

**História:** Como sistema, quero bloquear rotas restritas para quem não tem o papel necessário.

## Critérios de aceite

- [x] Visitantes acessam as rotas públicas `/` e `/sobre`.
- [x] Uma rota declarada como protegida exige validação da sessão antes da exibição.
- [x] Visitante sem sessão válida é redirecionado para `/login`; após login, retorna ao caminho interno solicitado.
- [x] A rota `/admin` exige o papel `ADMINISTRADOR`; doador e voluntário autenticados são enviados para `/403`.
- [x] Papel ausente, desconhecido ou uma falha de validação de sessão nunca libera uma rota protegida.
- [x] A sessão restaurada é confirmada por `GET /auth/me`; token inválido ou expirado é descartado.
- [x] O JWT é mantido em `sessionStorage`, limitado à aba; logout limpa o token e volta para a página inicial `/`.
- [x] Após logout, rotas protegidas voltam a exigir autenticação; rotas públicas continuam acessíveis.
- [x] A API distingue ausência/token inválido (`401`) de papel sem permissão (`403`) por meio dos middlewares `authenticateToken` e `authorizeRoles`.
- [x] Os papéis são conferidos com a conta ativa no banco; papel alterado ou conta desativada não mantém acesso com JWT antigo.
- [x] Chamadas de login e validação de sessão passam pelo proxy da aplicação no desenvolvimento e no Nginx de produção.
- [x] Testes verificam redirecionamentos e permissões do guard, login/restauração da sessão no frontend e os resultados existentes dos middlewares; teste de integração verifica `GET /auth/me`.
- [x] As rotas administrativas de campanha encadeiam `authenticateToken` e `authorizeRoles('ADMINISTRADOR')`; os endpoints de outros domínios devem seguir a mesma regra quando forem implementados.
- [x] A API lista campanhas públicas ativas dentro do período e restringe listagem/CRUD administrativo a administradores autenticados.
- [x] O primeiro administrador é provisionado somente por comando local protegido; o cadastro público não promove contas nem aceita papel privilegiado.
- [ ] O fluxo de campanha deve associar itens e metas antes de tratar publicação como arrecadação funcional; progresso depende de doações e estoque confirmados.
- [ ] Para operações de doação, autorização também deve conferir a propriedade do recurso; possuir papel `DOADOR` não permite acessar agendamentos de outra pessoa.

## Política de acesso do sistema

| Recurso | Visitante | Doador | Voluntário | Administrador |
|---|---:|---:|---:|---:|
| Campanhas públicas e página institucional | Sim | Sim | Sim | Sim |
| Agendamentos próprios e histórico de doações | Não | Sim | Não | Conforme regra do endpoint |
| Operações de agendamento e estoque da ONG | Não | Não | Sim | Sim |
| Gerenciamento de campanhas | Não | Não | Não | Sim |
| `/admin` no frontend | Não | Não | Não | Sim |

## Estado de implementação e limite de escopo

O planejamento para refinar as regras existentes e implementar autorização nos recursos de domínio está em [Plano de refino de autenticação e autorização](plano-refino-autenticacao-autorizacao.md).

O frontend possui rotas públicas `/` e `/sobre`, `/login`, `/403` e `/admin`. O login e a validação de identidade consomem os endpoints existentes `POST /auth/login` e `GET /auth/me`. O guard protege `/admin`; a autorização no cliente é apenas uma camada de navegação e não substitui a autorização na API. A API expõe listagem/detalhe público e CRUD administrativo de campanhas sob `/api/campanhas` e `/api/admin/campanhas`.

No backend, `authenticateToken` valida assinatura, claims temporais limitadas a 15 minutos, usuário ativo e papel atual; `authorizeRoles` retorna `401` sem autenticação e `403` para papel não permitido. As rotas administrativas de campanha usam ambos os middlewares. Estoque e agendamento ainda não têm endpoints; quando forem desenvolvidos, devem aplicar os middlewares e as verificações de propriedade/estado da matriz acima, com testes HTTP próprios.

O uso de `sessionStorage` é limitado à aba, mas o token continua acessível ao JavaScript da página. Uma adoção futura de cookie `HttpOnly` requer mudança coordenada de autenticação, CSRF e configuração de CORS.

## Testes

```bash
cd frontend && pnpm test
cd frontend && pnpm build
cd backend && pnpm test
```

`backend/test/auth.integration.test.ts` também testa `GET /auth/me` com token e sem token quando `TEST_DATABASE_URL` aponta para um banco de teste válido.

## História de usuário — Logout

**História:** Como usuário logado, quero fazer logout, para encerrar minha sessão e impedir que outras pessoas usando esta aba acessem minhas rotas restritas.

### Critérios de aceite

- [x] O botão “Sair” fica visível para uma sessão autenticada e aciona o logout; visitantes não veem uma ação de logout.
- [x] Ao fazer logout, a store limpa usuário, token e estado de sessão, e remove `conecta-sertao-token` do `sessionStorage`.
- [x] O logout é local, imediato e não depende da disponibilidade da API; JWTs são stateless e não existe endpoint de revogação/logout no backend.
- [x] Após a limpeza da store, a navegação substitui o histórico atual e redireciona para a página pública inicial (`/`).
- [x] A interface deixa de exibir ações e conteúdo dependentes de autenticação assim que a sessão é encerrada.
- [x] Após logout, acessar diretamente ou navegar para uma rota protegida redireciona para `/login` e não renderiza o conteúdo restrito.
- [x] A tentativa de restaurar a sessão após logout não recupera o token removido; acesso protegido continua bloqueado até novo login válido.
- [x] Rotas públicas, como `/` e `/sobre`, permanecem acessíveis depois do logout.
- [x] A navegação após logout não oferece retorno pelo botão “voltar” à tela restrita já visitada.
- [x] Testes cobrem limpeza de usuário/token/store e armazenamento, destino público `/`, e rejeição de rota protegida após logout.

### Planejamento executado

1. **Store:** manter o logout como operação local, limpar estado reativo e token do `sessionStorage`; não chamar API de logout inexistente.
2. **Navegação global:** atualizar o handler do botão “Sair” para chamar a store e então substituir a rota atual por `/`.
3. **Autorização de rotas:** reutilizar o guard existente; sem usuário após logout, a rota protegida deve retornar a `/login` com o destino pretendido, enquanto páginas públicas seguem disponíveis.
4. **Testes:** cobrir a limpeza da sessão, ausência de requisição ao backend, continuação na home pública e bloqueio ao tentar acessar `/admin` novamente.
5. **Validação:** executar a suíte frontend e o build de produção.

### Estado

A store já removia o token e limpava seu estado; a lacuna era o destino do redirecionamento, que levava ao login. O botão agora redireciona à home, substituindo a entrada de histórico, e testes verificam que a rota protegida continua bloqueada após o logout. Como não há sessão no servidor nem endpoint de revogação, cópias de um JWT obtidas fora do navegador permanecem válidas até expirar; a garantia desta história é limpar e encerrar a sessão local.
