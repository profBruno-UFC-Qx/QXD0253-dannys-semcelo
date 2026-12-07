# Ambiente Docker

## Desenvolvimento

Copie `.env.example` para `.env`, defina `JWT_SECRET` com pelo menos 32 bytes
(por exemplo, gere um valor com `openssl rand -base64 32`) e suba os serviços:

```sh
docker compose up --build
```

- Frontend com hot reload: http://localhost:5173
- API: http://localhost:3000
- PostgreSQL acessível pelo host em `localhost:5433`

O código é montado dentro dos containers e os diretórios `node_modules` ficam
em volumes nomeados para evitar incompatibilidade com dependências do host.
Se o hot reload não detectar alterações no Docker Desktop, defina
`VITE_USE_POLLING=true` no `.env`.

Sem `RESEND_API_KEY`, a API salva os links de confirmação de e-mail e redefinição de senha em
`/tmp/conecta-sertao-emails.log` no container para uso local. Para enviar mensagens reais, configure `RESEND_API_KEY`
e `EMAIL_FROM` com um remetente permitido pelo provedor. O endereço do frontend
usado nos links é definido por `FRONTEND_URL`.

Para encerrar sem apagar o banco, use `docker compose down`. Para apagar também
os dados locais do PostgreSQL, use `docker compose down -v`.

## Produção

Configure `.env` com credenciais fortes para PostgreSQL e uma tag de imagem,
por exemplo `APP_VERSION=1.0.0`, e informe `FRONTEND_URL` com HTTPS, `RESEND_API_KEY` e
`EMAIL_FROM` para habilitar confirmações por e-mail. Configure também
`OUTBOX_ENCRYPTION_KEY` com um segredo aleatório independente de `JWT_SECRET`.
Construa e inicie usando os arquivos explícitos
de produção (isso não carrega o override de desenvolvimento):

```sh
docker compose -f docker-compose.yml -f docker-compose.prod.yml build
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

O Nginx entrega os arquivos estáticos do frontend na porta definida por
`WEB_PORT` (8080 por padrão) e encaminha `/auth/`, `/api/` e `/health/` à API,
mas não expõe `/health/db`. O serviço `migrate`
aplica as migrações Prisma antes de iniciar a API. O banco não publica porta
para o host em produção. O volume `postgres_data` mantém os dados entre
reinícios; mantenha backups fora do container.

Antes de atualizar a versão de PostgreSQL ou aplicar migrações em um ambiente
com dados importantes, faça e valide um backup. Configure TLS e um proxy de
borda/firewall no ambiente de implantação conforme a infraestrutura usada.
Com apenas o Nginx entre o cliente e a API, use `TRUSTED_PROXY_HOPS=1`.
Se houver também um proxy TLS externo, configure `TRUSTED_PROXY_HOPS=2` e restrinja
o acesso direto ao Nginx para impedir cabeçalhos de proxy forjados.
