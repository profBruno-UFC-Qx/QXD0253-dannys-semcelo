# 📦 Entrega final — Conecta Sertão

O Conecta Sertão é uma aplicação web para apoiar a gestão de doações de uma ONG. Ela reúne a divulgação de campanhas, o agendamento de coletas e o controle de estoque em uma plataforma acessível a visitantes, doadores, voluntários e administradores.

**Disciplina:** QXD0253 — Web 2

**Integrante:** Gildean Morais da Silva — matrícula 581425 — Engenharia de Software

## 💻 Como executar o projeto

### Pré-requisitos

- Docker e Docker Compose instalados e em execução.
- Git para obter o repositório.
- OpenSSL para gerar o segredo de autenticação, ou outra ferramenta equivalente.
- Portas 5173, 3000 e 5433 disponíveis para a configuração padrão.

### Execução com Docker

Na raiz do repositório:

1. Crie o arquivo de configuração local e gere um segredo:

   ```bash
   cp .env.example .env
   openssl rand -base64 32
   ```

   Copie o valor gerado para `JWT_SECRET` no arquivo `.env`. As demais configurações padrão são adequadas para desenvolvimento local. Não publique esse arquivo nem use suas credenciais de desenvolvimento em produção.

2. Construa e inicie os serviços:

   ```bash
   docker compose up --build -d
   ```

   O Compose inicia PostgreSQL, API e frontend; o serviço de migração aplica as alterações do banco automaticamente. Na primeira execução, a construção e inicialização podem demorar alguns minutos. Para acompanhar os serviços, use `docker compose logs -f`.

3. Acesse o frontend em **http://localhost:5173**. A API está em `http://localhost:3000`; os endereços `/health` e `/health/db` permitem verificar, respectivamente, a aplicação e sua conexão com o banco.

4. Para preencher um banco de desenvolvimento com dados fictícios e contas para demonstração, após a API iniciar execute:

   ```bash
   docker compose exec -e SEED_TEST_DATA=1 api pnpm db:seed:manual
   ```

   O comando cria campanhas, itens, coletas e contas dos três papéis. Use-o somente em um banco de desenvolvimento ou homologação: ele adiciona dados e não restaura o cenário quando executado novamente. As credenciais estão na próxima seção.

5. Para encerrar os serviços mantendo os dados:

   ```bash
   docker compose down
   ```

O banco usa um volume persistente. Detalhes sobre desenvolvimento local sem Docker para a aplicação, configuração de produção e serviços de e-mail estão em [DOCKER.md](DOCKER.md), [backend/README.md](backend/README.md) e [frontend/README.md](frontend/README.md).

## 🔑 Credenciais de acesso para teste

Depois de executar o seed acima, use a senha **`Sertao@Teste2026!`** com as contas fictícias:

| Papel | E-mail | Acesso principal |
|---|---|---|
| Administrador | `admin@teste.example` | Campanhas, catálogo, usuários, coletas e estoque |
| Voluntário | `voluntario@teste.example` | Gestão de coletas e movimentação de estoque |
| Doador | `ana@teste.example` | Agendamento e histórico das próprias doações |
| Doador | `bruno@teste.example` | Segundo doador, útil para verificar separação de dados |

O visitante pode acessar o mural, os detalhes das campanhas e a página institucional sem autenticação. O cadastro público cria contas de doador. As credenciais são exclusivas para demonstração local; o [roteiro de testes manuais](docs/roteiro-testes-manuais.md) descreve os dados fictícios e outros cenários.

Para criar o primeiro administrador sem o seed, consulte o procedimento `admin:bootstrap` em [backend/README.md](backend/README.md). Em desenvolvimento, sem chave do serviço de e-mail, os links de confirmação e recuperação são registrados no arquivo `/tmp/conecta-sertao-emails.log` dentro do contêiner da API. Para consultá-lo, use `docker compose exec api cat /tmp/conecta-sertao-emails.log` após solicitar o envio.

## 🚩 Funcionalidades entregues

- Mural público paginado, detalhes e metas de campanhas, além de página institucional.
- Cadastro, login, recuperação de senha, perfil e controle de acesso por papel.
- Agendamento de doações e consulta do histórico pelo doador.
- Gestão de coletas por voluntários e administradores, com conferência das quantidades recebidas.
- Inventário com registro de entradas e saídas, níveis de estoque e catálogo de itens.
- Administração de campanhas, metas, usuários e permissões. A conclusão de uma coleta registra o recebimento e atualiza o estoque e o progresso da campanha.

## 🤖 Uso de ferramentas de Inteligência Artificial

Durante o desenvolvimento, foram utilizados os modelos GPT, por meio do Codex, e Gemini, por meio do Antigravity, como apoio técnico para:

- Estudar as tecnologias adotadas, boas práticas e formas de integração entre as bibliotecas.
- Refinar requisitos e elaborar critérios de aceite claros e verificáveis.
- Verificar a consistência entre protótipos e interfaces implementadas.
- Sugerir cenários de teste, incluindo casos de borda.
- Revisar o código e identificar possíveis falhas e melhorias de legibilidade e organização.

As sugestões e os trechos gerados foram revisados, adaptados ao projeto e submetidos a testes práticos. As decisões de engenharia permaneceram sob responsabilidade do desenvolvedor.

## 🏗️ Maiores dificuldades encontradas

Os principais desafios técnicos identificados no projeto foram:

- Integrar campanhas, doações, agendamentos e estoque, garantindo que a confirmação de uma coleta atualize os dados relacionados de forma consistente.
- Aplicar as permissões de cada papel e restringir o acesso do doador aos próprios agendamentos, tanto na interface quanto na API.
- Tratar concorrência e operações repetidas, evitando que edições simultâneas sobrescrevam dados ou que uma nova tentativa duplique registros e movimentações.
- Configurar autenticação, recuperação de senha, envio de e-mails e os serviços necessários à execução local.


## ⚠️ Limitações conhecidas

- A API permite editar ou reagendar uma coleta em condições específicas, mas o histórico do doador não oferece formulário para essa edição. A interface também oferece menos opções de cancelamento que a API.
- O histórico e a gestão de coletas não oferecem filtros específicos para todos os estados disponíveis.
- A imagem da campanha é informada por URL; não há upload de imagem. As preferências de notificação são armazenadas, mas não representam um sistema completo de notificações proativas.
- O inventário não apresenta uma tela de extrato completo das movimentações.

O [roteiro de homologação](docs/roteiro-testes-manuais.md) detalha esses cenários. Algumas observações desse roteiro são anteriores à implementação da tela de gestão de usuários; a rota atual é `/admin/usuarios`.

## 🧪 Testes

O projeto possui testes de backend, frontend e testes ponta a ponta com Cypress. Com Node.js **22.12 ou superior** e pnpm **12.8.1**, execute em terminais separados:

```bash
cd backend
pnpm install --frozen-lockfile
pnpm test
```

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

Os testes de integração do backend exigem um PostgreSQL descartável configurado em `TEST_DATABASE_URL` e migrations aplicadas; instruções estão no [README do backend](backend/README.md). A suíte E2E e os resultados registrados no projeto estão em [docs/e2e-problemas-encontrados.md](docs/e2e-problemas-encontrados.md). A existência desses registros não substitui a execução dos testes no ambiente de avaliação.

## 🖥️ Tecnologias e bibliotecas utilizadas

- **Frontend:** Vue 3, TypeScript, Vite, Vue Router, Pinia e Quasar.
- **Backend:** Node.js, Express 5 e TypeScript; autenticação com JWT e senhas protegidas com bcrypt.
- **Persistência:** PostgreSQL 17 e Prisma ORM, com migrations versionadas.
- **Infraestrutura:** Docker, Docker Compose e Nginx para servir o frontend em produção.
- **Testes e qualidade:** Vitest, Cypress, testes do Node.js, ESLint e vue-tsc.
- **E-mail:** integração com Resend; em desenvolvimento, os links podem ser registrados localmente.

A proposta, os diagramas e demais documentos do projeto estão em [PROPOSTA.md](PROPOSTA.md) e no diretório [docs](docs/).
