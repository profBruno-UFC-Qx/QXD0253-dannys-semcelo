# Backend — Gestão de ONG

API Express 5 com Node.js, TypeScript, Prisma 7 e PostgreSQL. O Docker Compose sobe a API e o banco para desenvolvimento local.

## Requisitos

- Node.js 22.12+ e pnpm 12.8.1 para execução local
- Docker com Compose para o PostgreSQL ou para a pilha completa

## API local com banco no Docker

```bash
cd backend
cp .env.example .env
pnpm install --frozen-lockfile
docker compose up -d db
pnpm db:deploy
pnpm dev
```

O PostgreSQL fica disponível no host em `localhost:5433` (configurável por `POSTGRES_PORT`). A API responde em `http://localhost:3000/health`. Use `http://localhost:3000/health/db` para verificar a conexão com o PostgreSQL.

## API e banco no Docker

```bash
cd backend
docker compose up --build --wait -d
curl http://localhost:3000/health/db
docker compose down
```

O banco usa um volume persistente. As credenciais de `compose.yaml` e `.env.example` são apenas para desenvolvimento local.

## Autenticação e autorização

Defina `JWT_SECRET` como um segredo aleatório de pelo menos 32 bytes antes de iniciar a API. Gere um valor local com `openssl rand -base64 32`; não use nem versione o segredo de exemplo.

- `POST /auth/cadastro`: cadastro público de doador.
- `POST /auth/login`: recebe `{"email":"...","senha":"..."}` e retorna um token Bearer com validade de 15 minutos.
- `GET /auth/me`: exige `Authorization: Bearer <token>` e retorna o identificador e papel atuais do usuário.
- `GET /auth/conta` e `PATCH /auth/conta/nome`: consulta e atualiza o nome da conta autenticada.
- `POST /auth/conta/email`: exige senha atual, envia uma confirmação para o novo endereço e mantém o e-mail atual até o link ser confirmado. `POST /auth/email/confirmar` consome o link de uso único, válido por 30 minutos.
- `POST /auth/senha/recuperar`: recebe `{"email":"..."}` e sempre responde `202` para um e-mail válido, exista ou não a conta. O link de redefinição é enviado ao endereço atual da conta.
- `POST /auth/senha/redefinir`: recebe `{"token":"...","senhaNova":"..."}`; exige token válido e senha forte, consome o link e revoga as sessões anteriores.
- `GET /api/campanhas`: lista campanhas ativas e dentro do período, com paginação `page`/`limit`; `GET /api/campanhas/:id` retorna apenas campanhas públicas.
- `/api/admin/campanhas`: lista, cria, atualiza e remove campanhas; todas as operações exigem token válido e papel `ADMINISTRADOR`. A listagem inclui `progressoMedio` (percentual inteiro de 0 a 100, ou `null` sem metas) em cada campanha. Novas campanhas começam como rascunho. `PUT /api/admin/campanhas/:id` substitui os campos editáveis e metas; `DELETE` só remove campanhas sem doações vinculadas.
- `GET /api/admin/categorias` lista todas as categorias do catálogo. `POST /api/admin/categorias` recebe `{ "nome": "Alimentos" }` e cria uma categoria; nome repetido retorna `409`.
- `GET /api/admin/itens` lista itens ativos. `POST /api/admin/itens` recebe `{ "nome": "Arroz", "unidadeMedida": "kg", "categoriaId": "<uuid>" }` e cria um item ativo para as metas. Essas rotas exigem administrador autenticado. O painel permite cadastrar uma categoria e seu primeiro item antes de criar campanhas com metas.

A listagem administrativa ordena campanhas pela data de cadastro mais recente, para que um rascunho recém-criado apareça na primeira página. O mural público continua ordenado pela data de início da campanha.

O cadastro administrativo aceita `titulo`, `descricao`, `inicioEm`, `encerraEm` e `fotoUrl`, além de `metas` opcional (lista vazia ou omitida cria um rascunho sem metas). Cada meta usa `{"itemId":"<uuid>","quantidadeMeta":"500.250"}` e referencia um item ativo do catálogo. Quantidades são decimais positivas com até 9 dígitos inteiros e 3 casas decimais. Campanha e metas são gravadas na mesma transação. A resposta administrativa inclui o administrador autenticado e as metas persistidas; o `POST` não publica a campanha.

O `PUT` exige a representação editável completa, incluindo `encerraEm`, `fotoUrl` (ambos `null` quando ausentes) e `metas` (array vazio permitido apenas em rascunhos). A listagem administrativa e as respostas de escrita incluem `versao`; envie seu valor como ETag no cabeçalho `If-Match` tanto em `PUT` quanto em `PATCH` para evitar sobrescrever uma edição concorrente. Status e autoria não são alteráveis por `PUT`; `PATCH` altera campos parciais ou faz a transição de status. Campanhas encerradas não podem ser editadas por nenhuma das duas rotas; metas com recebimentos confirmados não podem ser removidas. Tentativas de exclusão com doações vinculadas retornam `409` e preservam o histórico. Edições completas e exclusões bem-sucedidas geram auditoria.

O cadastro público nunca cria papel privilegiado. Depois de aplicar as migrations e compilar a API, provisione o primeiro administrador pelo comando local `pnpm admin:bootstrap`, fornecendo `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL` e `BOOTSTRAP_ADMIN_PASSWORD` por um gerenciador de segredos. O comando usa bcrypt, cria somente o primeiro administrador, falha se já houver um administrador ou se o e-mail pertencer a qualquer usuário e serializa execuções concorrentes com lock transacional no PostgreSQL. Não coloque a senha em scripts versionados, no histórico do shell ou em uma rota HTTP.

No Compose, com as três variáveis já fornecidas ao ambiente do operador, execute o bootstrap no container da API:

```bash
docker compose exec \
  -e BOOTSTRAP_ADMIN_NAME \
  -e BOOTSTRAP_ADMIN_EMAIL \
  -e BOOTSTRAP_ADMIN_PASSWORD \
  api pnpm admin:bootstrap
```

O login permite até cinco falhas (`401`) por endereço IP a cada 15 minutos; ao exceder o limite, responde `429` com cabeçalhos `RateLimit`. Respostas bem-sucedidas e erros de validação não consomem tentativas. No Compose, a API confia em exatamente um salto de proxy, correspondente ao Nginx da aplicação, para identificar o cliente. Não exponha a porta da API diretamente à internet nem coloque outro proxy sem rever `trustedProxyHops` em `src/config/security.ts`: essa contagem precisa corresponder à topologia e somente a proxies controlados podem encaminhar o tráfego. O contador padrão é mantido em memória por processo e reinicia junto com a API; use um armazenamento compartilhado antes de executar múltiplas réplicas.

Alterações de e-mail exigem a senha atual, armazenam somente o hash do token de confirmação, expiram após 30 minutos e notificam o endereço anterior após a conclusão. A recuperação de senha começa na tela de login, limita solicitações por IP e por conta e usa um token aleatório com hash no banco, válido por 30 minutos e de uso único. A senha nova é salva com bcrypt; a versão da sessão aumenta e invalida os JWTs anteriores. Uma mensagem avisa quando a senha é redefinida. Em desenvolvimento, configure `FRONTEND_URL` para a origem do frontend; a ausência de `RESEND_API_KEY` faz o link ser exibido no log local da API. Em produção, configure `FRONTEND_URL` com HTTPS, `RESEND_API_KEY` e `EMAIL_FROM` com valores do ambiente de implantação.

O JWT inclui `sub`, `id`, `papel`, `versaoSessao`, `iat` e `exp`; `id` e `sub` devem corresponder e a duração máxima aceita é de 15 minutos. O middleware valida assinatura HS256, claims e expiração e confere no banco se o usuário continua ativo, se o papel não mudou e se a versão da sessão ainda corresponde. A API limita payloads JSON a 16 KB e devolve erros genéricos sem stack trace. Ausência ou invalidade do token resulta em `401`; papel sem permissão resulta em `403`. Para rotas de domínio, encadeie `authenticateToken` antes de `authorizeRoles` com os papéis permitidos. A política definida em `PROPOSTA.md` é: doadores gerenciam somente os próprios agendamentos; voluntários e administradores visualizam/atualizam agendamentos e movimentam estoque; somente administradores gerenciam campanhas. As rotas restantes ainda deverão aplicar essa política e a validação de propriedade dos recursos.

O catálogo de categorias e itens permite cadastrar metas sem inserções manuais no banco. O detalhe público calcula o progresso a partir das quantidades recebidas em doações efetivadas. O fluxo de recebimento e as movimentações de estoque pertencem aos módulos de doações e estoque e ainda precisam ser implementados para atualizar o progresso pelo uso normal da aplicação.

Os critérios e os casos de teste da história de login estão em [`docs/criterios-de-aceite-login.md`](../docs/criterios-de-aceite-login.md).

Para executar os testes HTTP de integração de autenticação e campanhas, configure `TEST_DATABASE_URL` para um banco PostgreSQL descartável cujo nome termine em `_test` ou `-test`, aplique as migrations nesse banco e rode:

```bash
DATABASE_URL="$TEST_DATABASE_URL" pnpm db:deploy
pnpm test:integration
```

Os testes verificam login, recuperação de senha, revogação das sessões, proteção por papel e CRUD de campanhas pela API; criam e removem os dados de teste. Eles não executam sem `TEST_DATABASE_URL` e rejeitam bancos cujo nome não tenha sufixo de teste.

## Estrutura em camadas

```text
src/
├── app.ts                  # configura Express e registra as rotas
├── server.ts               # inicia a API e encerra a conexão ao parar
├── config/                 # lê e valida variáveis de ambiente
├── database/               # configura o Prisma Client
├── routes/                 # associa URLs a controllers
├── controllers/            # traduz HTTP para chamadas de serviço
├── services/               # regras e operações da aplicação
├── repositories/           # acesso ao PostgreSQL via Prisma
└── generated/              # Prisma Client gerado; ignorado pelo Git
```

O fluxo das funcionalidades é **rota → controller → service → repository → Prisma**. Os modelos persistidos são definidos em `prisma/schema.prisma`. Os endpoints `/health` e `/health/db` servem como exemplo dessa organização. Para novas funcionalidades, adicione os arquivos correspondentes nas camadas necessárias.

## Prisma e build

O schema contém usuários, endereços, campanhas e o catálogo básico de categorias e itens usado pelas metas de campanha. Para aplicar as migrations versionadas em um banco existente:

```bash
pnpm db:deploy
pnpm db:generate
```

Para novas alterações no schema, crie outra migration com `pnpm db:migrate --name nome_da_alteracao`. `pnpm build` gera o Prisma Client e compila o TypeScript; `pnpm start` executa o código compilado. No Docker, as migrations são aplicadas na inicialização da API. Os critérios de aceite da entidade estão em [`docs/criterios-de-aceite-usuario.md`](../docs/criterios-de-aceite-usuario.md).

### Confiabilidade operacional

- `TRUSTED_PROXY_HOPS=1` corresponde ao Nginx da implantação Docker. Use `0` se a API receber clientes diretamente. Evite expor a porta da API ao público quando confiar em cabeçalhos do proxy.
- Criação de agendamentos e movimentações aceitam `Idempotency-Key` (8 a 120 caracteres alfanuméricos, `.`, `_`, `:`, `-`). O frontend envia uma chave por operação. Repetir a mesma chave e o mesmo corpo devolve o resultado original; outro corpo devolve `409`. As chaves persistem por sete dias.
- Alterações de e-mail e recuperação de senha gravam notificações criptografadas em `email_outbox` na mesma transação que seus dados. O processo da API reserva uma mensagem a cada cinco segundos e a envia fora da transação; leases vencidos podem ser retomados após 30 segundos. Falhas recebem até cinco tentativas com espera progressiva. Mensagens enviadas ou falhas são removidas após sete dias. Configure `OUTBOX_ENCRYPTION_KEY` com segredo aleatório de pelo menos 32 bytes (obrigatório em produção) e mantenha-o estável entre implantações; mensagens antigas cifradas com `JWT_SECRET` ainda podem ser lidas até saírem da fila.
- Sem `RESEND_API_KEY` fora de produção, mensagens são salvas em `/tmp/conecta-sertao-emails.log` (permissão 0600), ou no caminho `DEV_EMAIL_FILE`, para testar links de confirmação e recuperação localmente. Esse arquivo contém tokens: mantenha-o fora de diretórios públicos e apague-o ao terminar os testes.
- O worker garante entrega com tentativas, mas o provedor pode receber uma duplicata se o processo cair após aceitar a mensagem e antes de confirmar a transação. Operações HTTP que criam recursos devem usar `Idempotency-Key` nas novas tentativas.
- O contrato dos fluxos de estoque e agendamento está em `docs/api-contract.yaml`. A rota canônica é `/api/agendamentos`; atualização parcial do doador usa `PATCH /api/agendamentos/:id` e mudança de estado usa `PATCH /api/agendamentos/:id/status`.

## Dados e roteiro para homologação manual

O [roteiro completo](../docs/roteiro-testes-manuais.md) mapeia telas, perfis,
fluxos integrados, validações e limitações atuais. Em banco descartável com as
migrations aplicadas, execute:

```bash
SEED_TEST_DATA=1 pnpm db:seed:manual
```

Esse comando adicional cria contas fictícias dos três perfis, campanhas em
situações diferentes, catálogo, coletas nos sete estados e movimentações
conciliadas com os saldos. Não depende do bootstrap e não substitui o seed
anterior. Recusa produção; repetir preserva o lote existente. Contas, senha,
quantidades esperadas e instruções para repetir a homologação estão no roteiro.

### Permissões do Prisma ao alternar entre Docker e execução local

Os Composes de desenvolvimento mantêm `/app/src/generated` em volume próprio
(`backend_generated`), para o contêiner não criar arquivos do Prisma com outro
proprietário no código do host. Depois de atualizar essa configuração, recrie a
API com `docker compose up -d --force-recreate api` no diretório do Compose usado.
O cliente local é gerado por `pnpm build` ou `pnpm db:generate`. Evite executar
esses comandos com `sudo`.
