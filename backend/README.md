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

O middleware de autenticação valida assinatura HS256 e expiração e confere no banco se o usuário continua ativo, usando o papel atual cadastrado. Ausência ou invalidade do token resulta em `401`; papel sem permissão resulta em `403`. Para rotas de domínio, encadeie `authenticateToken` antes de `authorizeRoles('ADMINISTRADOR')` (ou dos papéis permitidos). A política definida em `PROPOSTA.md` é: doadores gerenciam somente os próprios agendamentos; voluntários e administradores visualizam/atualizam agendamentos e movimentam estoque; somente administradores gerenciam campanhas. As rotas de domínio ainda serão implementadas e deverão acrescentar a validação de propriedade dos recursos.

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

O schema contém `Usuario` e `Endereco`. Para aplicar as migrations versionadas em um banco existente:

```bash
pnpm db:deploy
pnpm db:generate
```

Para novas alterações no schema, crie outra migration com `pnpm db:migrate --name nome_da_alteracao`. `pnpm build` gera o Prisma Client e compila o TypeScript; `pnpm start` executa o código compilado. No Docker, as migrations são aplicadas na inicialização da API. Os critérios de aceite da entidade estão em [`docs/criterios-de-aceite-usuario.md`](../docs/criterios-de-aceite-usuario.md).
