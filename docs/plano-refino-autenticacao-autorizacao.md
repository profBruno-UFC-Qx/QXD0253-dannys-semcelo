# Plano de refino de autenticação, autorização e funcionalidades protegidas

**Objetivo:** consolidar as regras de identidade e acesso já implementadas, corrigir lacunas operacionais identificadas na revisão e preparar a API para funcionalidades reais de campanhas, agendamentos e estoque.

**Escopo deste documento:** guia incremental de implementação. O progresso abaixo distingue o que já foi desenvolvido do que ainda precisa de implementação ou validação integrada.

## Progresso da implementação

- **Concluído nesta execução:** validação obrigatória de `iat`/`exp` e duração máxima do JWT; confiança explícita em um salto Nginx; limite de 16 KB para JSON e respostas seguras para erros de payload/servidor. Testes unitários e build do backend passaram.
- **Implementado, integração pendente:** API pública e CRUD administrativo de campanhas, interface de listagem/gestão e bootstrap local do primeiro administrador, com filtro temporal, estados, atribuição ao administrador autenticado e middlewares de papel. O teste HTTP com PostgreSQL está preparado, mas depende de `TEST_DATABASE_URL` e acesso de rede local.
- **Ainda pendente:** itens/metas de campanhas, agendamentos, estoque, verificação de propriedade desses recursos, UI consumindo as APIs e armazenamento compartilhado do rate limit para múltiplas réplicas.

## Estado atual e decisões

- O cadastro público cria somente usuários `DOADOR`; papéis privilegiados não podem ser escolhidos no formulário.
- O login emite JWT HS256 com validade configurada para 15 minutos.
- `authenticateToken` valida assinatura, claims básicas, conta ativa e papel atual no banco.
- `authorizeRoles` diferencia usuário ausente (`401`) de papel não permitido (`403`) e protege as rotas administrativas atuais de campanha.
- O frontend guarda o JWT em `sessionStorage` e protege `/admin` com um guard. Essa proteção controla navegação e apresentação, não substitui autorização na API.
- A API possui CRUD inicial de campanhas. Itens/metas, agendamentos e estoque ainda dependem de modelos e regras próprias; não se deve considerar esses dados protegidos até que as rotas servidoras existam e tenham autorização e testes próprios.
- O limitador de login usa armazenamento em memória e a API confia em um único salto de proxy, correspondente ao Nginx no Compose. Implantações com outra topologia ou múltiplas réplicas ainda precisam de configuração/armazenamento apropriados.

## Política funcional de acesso

Aplicar a política no backend, usando a identidade e o papel carregados pelo middleware de autenticação. Papel informado pelo cliente, armazenado no frontend ou presente isoladamente no JWT não é fonte de autorização.

| Recurso/operação | Visitante | Doador | Voluntário | Administrador |
|---|---:|---:|---:|---:|
| Consultar campanhas públicas | Sim | Sim | Sim | Sim |
| Criar, editar ou encerrar campanhas | Não | Não | Não | Sim |
| Criar agendamento de coleta | Não | Sim | Não | Conforme regra de operação |
| Consultar agendamentos | Não | Somente os próprios | Operacionais | Operacionais |
| Atualizar andamento de coleta | Não | Não | Sim | Sim |
| Consultar e movimentar estoque | Não | Não | Sim | Sim |
| Gerenciar usuários e papéis | Não | Não | Não | Sim, mediante fluxo administrativo explícito |
| Acessar painel `/admin` | Não | Não | Não | Sim, como controle de interface |

As operações devem validar também as regras de estado do domínio. Por exemplo, um doador só pode consultar, cancelar ou alterar dados permitidos de agendamentos que pertencem à sua conta; voluntário e administrador têm acesso operacional conforme as regras do serviço.

## Etapas planejadas

### 1. Fechar os critérios e contratos de segurança

- Atualizar `docs/criterios-de-aceite-login.md` e `docs/criterios-de-aceite-autorizacao.md` para distinguir critérios já implementados, pendentes e novos.
- Especificar o formato de erro consistente (`401`, `403`, `404`, `409`, `429` e `500`) e os contratos dos próximos endpoints.
- Definir como contas `ADMINISTRADOR` e `VOLUNTARIO` são criadas e alteradas. O cadastro público continuará sem aceitar papel; a promoção deve ser operação restrita, auditável e nunca depender de um campo enviado pelo próprio usuário.
- Confirmar a política de propriedade e as transições válidas de agendamento antes de implementar os respectivos endpoints.

**Aceite:** a matriz acima e cada contrato de endpoint indicam claramente quem pode executar a operação, em que recursos, e quais regras adicionais de propriedade/estado se aplicam.

### 2. Refinar a validação e o ciclo do JWT

Arquivos principais: `backend/src/services/auth.service.ts`, `backend/src/middleware/authentication.middleware.ts`, `backend/src/config/env.ts`, `backend/test/auth.middleware.test.ts` e `backend/test/auth.service.test.ts`.

- Exigir `exp` no token recebido, além de assinatura HS256, `sub`, `id` e papel válido; verificar que `id === sub` e que a validade emitida não excede 15 minutos. Manter a validade checada pelo `jwt.verify`.
- Definir e validar `iat` se for usado para impor a duração máxima. Rejeitar claims ausentes, tipos incorretos, expiração passada e duração acima da política.
- Continuar consultando a conta ativa e o papel atual no banco em cada autenticação. Garantir resposta `401` para conta desativada/inexistente ou token com papel desatualizado.
- Manter o cadastro limitado a `DOADOR`; não devolver hash, senha ou segredo em respostas ou logs.
- Avaliar explicitamente a política de encerramento de sessão: logout local remove o token do navegador, mas não revoga uma cópia já obtida. Se revogação imediata se tornar requisito funcional, planejar rotação de refresh token ou lista de revogação como mudança própria, incluindo persistência e proteção CSRF quando aplicável.

**Aceite:** JWT sem expiração, expirado, com claims inconsistentes ou com duração acima do limite nunca autentica; tokens normais continuam autenticando até expirar, desde que a conta permaneça ativa e o papel não mude.

### 3. Corrigir rate limit e comportamento atrás de proxy

Arquivos principais: `backend/src/app.ts`, `backend/src/middleware/login-rate-limit.middleware.ts`, `docker/nginx.conf`, `docker-compose.yml` e testes de integração.

- Configurar confiança somente para o proxy/rede de proxy realmente controlado pela implantação. Não habilitar confiança irrestrita em `X-Forwarded-For`.
- Validar que chamadas que passam pelo Nginx são limitadas pelo IP real do cliente, enquanto tentativas de falsificar esse cabeçalho não permitem trocar a chave do contador.
- Preservar a regra de até cinco falhas `401` por IP em 15 minutos; sucesso e erro de validação não contam. Adicionar cobertura para o sexto erro e para o comportamento do proxy.
- Antes de escalar para várias réplicas, trocar o contador em memória por armazenamento compartilhado com expiração, para que reinício ou balanceamento não zerem/dividam o limite.
- Confirmar no deploy qual é a cadeia de proxies confiáveis e documentar essa configuração por ambiente.

**Aceite:** atrás do proxy implantado, cada cliente recebe seu próprio contador, `X-Forwarded-For` forjado não contorna o limite e várias réplicas compartilham a contagem quando esse cenário for habilitado.

### 4. Consolidar erros e tornar as regras observáveis

Arquivos principais: `backend/src/app.ts`, controllers e testes HTTP.

- Adicionar tratamento centralizado de erros inesperados no Express, com resposta genérica em produção e sem stack trace, credenciais, JWT ou hash.
- Manter mensagens públicas genéricas para login inválido, conta desativada e usuário inexistente, sem indicar qual parte da credencial falhou.
- Registrar métricas/logs operacionais sem senha, token Bearer ou hash; revisar se eventos de bloqueio e falhas de autenticação precisam de auditoria.
- Definir limites de tamanho para o JSON recebido e respostas de erro coerentes para payload malformado/grande.

**Aceite:** erros inesperados não expõem detalhes internos; logs úteis para operação não contêm segredos; o contrato HTTP permanece uniforme.

### 5. Implementar autorização nos recursos reais da API

Criar rotas, controllers, services e repositories para os recursos priorizados, aplicando `authenticateToken` e `authorizeRoles` em cada rota protegida. Possíveis grupos, sujeitos à confirmação dos modelos do domínio:

1. **Campanhas:** consulta pública; criação, edição e encerramento somente por administrador.
2. **Agendamentos:** criação por doador autenticado; consulta de doador restrita aos próprios registros; consulta e atualização operacional por voluntário/administrador; validação de transições e cancelamento conforme regra de negócio.
3. **Estoque:** leitura e movimentações por voluntário/administrador, com validação de quantidades e registro da identidade que realizou cada movimentação.
4. **Administração de contas:** definir uma operação segura para atribuição de papéis privilegiados, com verificação de administrador no servidor e histórico de alteração.

- Em operações de propriedade, incluir `usuarioId`/dono no critério da consulta ou mutação do repositório, em vez de buscar por ID global e confiar apenas na tela.
- Retornar `404` para recurso inexistente e decidir consistentemente se recurso de outro usuário também retorna `404`, evitando revelar sua existência.
- Aplicar checagens de estado no service/repositório para impedir atualizações concorrentes inválidas; não deixar a regra somente no frontend.
- Criar migrations e atualizar o modelo relacional/documentação antes de considerar as rotas funcionais.

**Aceite:** requisições diretas à API seguem a mesma matriz da interface; alterar papel no cliente não concede acesso; um doador não acessa recursos de outro; papéis operacionais só executam as ações permitidas.

### 6. Refinar a sessão do frontend e as rotas

Arquivos principais: `frontend/src/stores/auth.ts`, `frontend/src/router/auth-guard.ts`, `frontend/src/router/index.ts`, `frontend/src/App.vue` e testes frontend.

- Manter `GET /auth/me` como validação da sessão restaurada; falha de rede deve bloquear rota protegida sem apagar um token potencialmente válido, enquanto `401`/resposta inválida deve limpar a sessão.
- Assegurar que falhas de login não preservem acidentalmente uma identidade/token anterior que possa ser interpretada como a conta pretendida.
- Fazer o guard aguardar uma única restauração concorrente e aplicar sempre o papel confirmado pela API; manter validação de destino de retorno apenas para caminhos internos.
- Exibir links/ações de acordo com o papel para melhorar a navegação, mantendo explícito que isso é apenas conveniência de interface.
- Cobrir logout e navegação após logout; registrar que o logout local não revoga tokens copiados e que o token atual está acessível a JavaScript via `sessionStorage`.
- Não migrar automaticamente para cookie `HttpOnly` sem implementar em conjunto CSRF, CORS, atributos `Secure`/`SameSite` e mudanças de contrato.

**Aceite:** sessão restaurada só é considerada válida após resposta da API; indisponibilidade nunca abre rota protegida; logout remove o estado da aba; destino de retorno não redireciona para origem externa.

### 7. Validação incremental e liberação

- Testes unitários dos serviços para hashing, normalização, papel fixo no cadastro, estados de conta e claims JWT.
- Testes de middleware para token sem `exp`, token expirado, papel alterado, conta desativada, `401` e `403`.
- Testes HTTP com banco descartável para cadastro/login, `/auth/me`, rate limit via proxy e novos endpoints de domínio.
- Testes de autorização por papel e por propriedade, incluindo tentativas de acesso direto à API e atualização de estados inválidos.
- Testes do frontend para restauração, indisponibilidade, erro de login, guard, retorno interno e logout.
- Revisar migrations, documentação de ambiente e comportamento atrás do Nginx antes de liberar a funcionalidade.

Comandos a executar quando as etapas de implementação correspondentes estiverem prontas:

```bash
cd backend && pnpm test
cd backend && pnpm test:integration
cd backend && pnpm build
cd frontend && pnpm test
cd frontend && pnpm build
```

O teste de integração deve usar `TEST_DATABASE_URL` descartável com migrations aplicadas. Se o proxy fizer parte do cenário de deploy, incluir também teste HTTP através do Nginx; teste direto à API não valida a identificação do cliente nesse caminho.

## Ordem sugerida

1. Fechar política de acesso, propriedade, estados e provisionamento de papéis privilegiados.
2. Endurecer claims de JWT e corrigir a chave de IP do limitador no proxy.
3. Padronizar erros e observabilidade sem segredos.
4. Implementar um recurso de domínio de ponta a ponta, começando por campanhas ou agendamentos, com autorização e testes HTTP.
5. Implementar os demais recursos na mesma arquitetura e completar a administração de papéis.
6. Ajustar navegação do frontend para os endpoints funcionais e executar a validação integrada.

As etapas 1 a 3 refinam diretamente as lógicas já existentes. As etapas 4 a 6 transformam a matriz de papéis em funcionalidades servidoras e de interface. A prioridade de campanha versus agendamento deve seguir o escopo do produto, mas nenhum recurso protegido deve ser publicado sem a autorização na API.
