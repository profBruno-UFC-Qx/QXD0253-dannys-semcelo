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

O schema inicial define apenas o provedor PostgreSQL. Adicione os modelos em `prisma/schema.prisma` e crie a primeira migration com:

```bash
pnpm db:migrate --name init
pnpm db:generate
```

Depois, use `pnpm db:deploy` para aplicar migrations existentes em outros ambientes. `pnpm build` gera o Prisma Client e compila o TypeScript; `pnpm start` executa o código compilado. No Docker, as migrations são aplicadas na inicialização da API.
