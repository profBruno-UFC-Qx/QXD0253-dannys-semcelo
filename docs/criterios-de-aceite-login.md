# História de usuário — Cadastro e login integrados à API

**História:** Como visitante, quero preencher o formulário de cadastro ou login integrado à API real, para criar minha conta e acessar a plataforma.

**Referência visual:** [Tela de login e cadastro](projeto-conecta-sertao-aps/telas/login-e-cadastro/screen.png).

## Escopo e contrato atual

- O cadastro público cria uma conta com papel `DOADOR`; não permite ao visitante escolher um papel privilegiado.
- O formulário deve enviar nome, e-mail e senha para `POST /auth/cadastro` como `{ "nome": "...", "email": "...", "senha": "..." }`. A API responde `201` com dados públicos do usuário, sem token.
- O login envia e-mail e senha para `POST /auth/login` como `{ "email": "...", "senha": "..." }`. A API responde `200` com `{ "token": "...", "usuario": { "id": "...", "nome": "...", "email": "...", "papel": "..." } }`.
- Como o cadastro não autentica automaticamente, após o `201` a interface confirma a criação da conta e permite ir ao modo de login; não deve inventar nem persistir um token.
- A referência mostra os modos “Entrar” e “Criar Conta”. O escopo inicial usa os campos suportados pelo endpoint atual; campos adicionais da referência só entram se houver requisito e contrato de API correspondente.

## Critérios de aceite

### Formulário e validação

- [x] A rota/tela de autenticação permite alternar entre “Entrar” e “Criar Conta”, preservando a referência visual e funcionando em telas estreitas e largas.
- [x] No cadastro são solicitados nome, e-mail e senha; no login, e-mail e senha. Os rótulos, mensagens e ações estão em português e identificam claramente o modo atual.
- [x] Campos obrigatórios vazios e formatos inválidos são apontados na tela antes do envio, sem depender somente da validação nativa do navegador.
- [x] As regras visíveis são compatíveis com o backend: nome não vazio e até 255 caracteres; e-mail válido e até 255 caracteres; senha de cadastro com 8 a 72 bytes UTF-8; senha de login não vazia e até 72 bytes UTF-8.
- [x] Espaços externos do nome e do e-mail são tratados consistentemente; o e-mail é normalizado para minúsculas. A senha não é aparada nem transformada.
- [x] Erros de validação retornados pela API (`400`) são exibidos junto ao formulário, em linguagem compreensível, sem apagar os valores que podem ser corrigidos; a senha não é exibida em mensagens.
- [x] E-mail já cadastrado (`409`), credenciais incorretas/conta indisponível (`401`), limite de tentativas (`429`), falha de rede e erro inesperado recebem mensagens apropriadas sem expor detalhes internos.
- [x] Durante o envio, a ação apresenta estado de carregamento e impede submissões duplicadas; ao terminar com erro, volta a permitir nova tentativa.
- [x] Mensagens de erro e sucesso são perceptíveis por tecnologia assistiva, associados ao formulário/campo e não comunicados apenas por cor.

### Cadastro e persistência no backend

- [x] Enviar cadastro válido chama `POST /auth/cadastro` com o contrato descrito e cria a conta no PostgreSQL.
- [x] O cadastro bem-sucedido retorna confirmação visível, não inclui hash de senha e não autentica automaticamente; a pessoa consegue seguir para login.
- [x] Nome, e-mail e senha inválidos retornam `400` com mensagem compreensível; a senha deve ter no mínimo 8 e no máximo 72 bytes UTF-8 para ser compatível com bcrypt.
- [x] E-mail é normalizado antes da persistência; endereço duplicado retorna `409`, inclusive em cadastros concorrentes, protegido pela restrição única do banco.
- [x] A senha é persistida somente como hash bcrypt (custo 12 no serviço atual); senha em texto puro nunca é gravada, devolvida ou registrada em logs.
- [x] Uma conta criada publicamente recebe papel `DOADOR`; campos de papel fornecidos pelo cliente não alteram esse valor.

### Login, token e sessão

- [x] Enviar credenciais válidas chama `POST /auth/login`; a resposta é validada antes de atualizar o estado de autenticação.
- [x] Login bem-sucedido salva o token na store Pinia e em `localStorage`, junto da identidade/papel público; não salva senha nem dados sensíveis desnecessários.
- [x] Credenciais inválidas, conta desativada ou papel inválido não criam sessão nem deixam token antigo incorretamente ativo.
- [x] Após o login, a pessoa segue para o destino interno solicitado ou para a página inicial; URLs externas e destinos de login não podem ser usados como redirecionamento.
- [x] Ao restaurar uma sessão, o frontend valida o token em `GET /auth/me`; token expirado/inválido é removido e não concede acesso. Indisponibilidade da API é informada e não libera rota protegida.
- [x] Logout remove o token da store e do `localStorage`; o evento de armazenamento encerra a sessão nas outras guias abertas.
- [x] Ao abrir ou recarregar a aplicação, o token persistido é validado com `/auth/me`; tokens inválidos são removidos. Tokens antigos da sessão da guia são migrados uma vez para `localStorage`.
- [x] As chamadas usam o proxy da aplicação em desenvolvimento e produção; o frontend não depende de URL local fixa nem contorna as configurações de CORS/proxy.

### API e proteção operacional

- [x] `POST /auth/cadastro` responde `201` com dados públicos; `POST /auth/login` responde `200` com JWT e usuário público; erros usam os status `400`, `401`, `409` e `429` previstos.
- [x] JWT é assinado com HS256 usando `JWT_SECRET` configurado com pelo menos 32 bytes, identifica o usuário por `sub` e `id`, inclui `papel` e expira em 15 minutos.
- [x] A validação de JWT exige assinatura, algoritmo, expiração e claims obrigatórias; o middleware confirma no banco que a conta está ativa e que o papel continua válido.
- [x] Credenciais incorretas, conta desativada ou papel inválido retornam `401` sem emitir token; rota protegida diferencia falta de autenticação (`401`) de papel sem permissão (`403`).
- [x] O limite atual permite até cinco falhas de login por IP a cada 15 minutos; sucesso e erro de validação não contam como falha. Configuração de proxy confiável é explícita antes de usar IP encaminhado.
- [x] Respostas nunca incluem senha, hash ou segredo; somente a resposta de login inclui o JWT, e credenciais/tokens não são registrados em logs. Erros inesperados não retornam mensagens internas/stack trace ao cliente.

## Planejamento de implementação

O plano abaixo foi executado para completar a história. O teste HTTP com persistência real e a conferência manual de apresentação/acessibilidade ainda dependem do ambiente descrito na definição de pronto.

| Etapa | Trabalho | Áreas/arquivos principais | Dependência e saída |
|---|---|---|---|
| 1. Confirmar contrato e escopo | Concluído: referência conferida; cadastro público cria somente `DOADOR`; campos e respostas seguem os endpoints atuais; cadastro não autentica automaticamente. | Esta história; tela referenciada; `backend/README.md` | Campos visuais sem suporte de API foram mantidos fora do escopo. |
| 2. Backend — validar cadastro e login | Concluído: cadastro/login, validação, normalização, hash bcrypt, unicidade, erros HTTP e resposta pública; regra mínima de senha alinhada a 8 bytes UTF-8. | `backend/src/controllers/auth.controller.ts`; serviços, rotas, repositório e schema | Controller e serviço cobertos por testes unitários; integração preparada para PostgreSQL descartável. |
| 3. Backend — token e segurança | Concluído: JWT, `/auth/me`, middlewares, rate limit e validação de conta ativa/papel. | `backend/src/config/env.ts`; `backend/src/middleware/`; `backend/src/services/auth.service.ts` | Proxy confiável e store compartilhado continuam pendentes somente para implantação aplicável. |
| 4. Frontend — tela e modos | Concluído: modos login/cadastro, validação alinhada à API, mensagens, loading, confirmação, acessibilidade e layout responsivo. | `frontend/src/views/LoginView.vue`; `frontend/src/views/auth-form-validation.ts` | Build e testes de validação executados. |
| 5. Frontend — store e sessão | Concluído: cadastro sem criar sessão; login integrado, token validado antes de salvar, limpeza após `401`, restauração e logout. | `frontend/src/stores/auth.ts`; `frontend/src/types/auth.ts`; guard e router | Testes da store e do guard executados. |
| 6. Testes de backend | Concluído em unitários; integração ampliada para contrato público, duplicidade e login normalizado. | `backend/test/auth*.test.ts` | A execução HTTP real depende de `TEST_DATABASE_URL`. |
| 7. Testes de frontend | Concluído para store e regras da tela; cobre cadastro, normalização, erro de conflito, limites UTF-8, sessão e guard. | `frontend/test/auth-store.test.ts`; `frontend/test/auth-form-validation.test.ts`; `frontend/test/auth-guard.test.ts` | Testes executados sem credenciais reais. |
| 8. Integração e entrega | Proxy e documentação conferidos; integração HTTP executada com PostgreSQL descartável. | `frontend/vite.config.ts`; `docker/nginx.conf`; documentação | Revisão manual em navegador/leitor de tela continua indicada. |

## Estratégia de testes e definição de pronto

### Backend

- Unitários do serviço: cadastro normaliza e-mail/nome, aplica hash bcrypt, força papel `DOADOR`, rejeita e-mail existente e traduz conflito único concorrente; login aceita credenciais válidas e rejeita senha errada, conta desativada e papel desconhecido.
- Unitários do controller: campos ausentes/tipos incorretos/limites (`400`), cadastro (`201` sem token/hash), e-mail duplicado (`409`), login (`200`/`401`), limite (`429`) e falha inesperada sem detalhe interno.
- Integração HTTP com PostgreSQL de teste: cadastrar, conferir persistência/hash/ausência de segredo na resposta, logar com a senha original, verificar claims/expiração, consultar `/auth/me`, testar senha incorreta/duplicidade e remover dados criados ao final.
- O banco usado por `TEST_DATABASE_URL` deve ser descartável, terminar em `_test` ou `-test` e receber as migrations antes da execução.

### Frontend

- Store: payloads exatos de cadastro/login, tratamento de todos os status, resposta inválida, indisponibilidade, gravação do token apenas depois de resposta válida, restauração/limpeza e logout.
- Tela: campos e regras de validação, alternância entre modos, mensagem ligada ao erro correto, preservação de entradas, spinner/botão bloqueado, acessibilidade e sucesso do cadastro sem criar token.
- Fluxo integrado: API indisponível, cadastro seguido de login, login válido com token salvo, destino protegido/restauração e logout. A revisão manual pendente deve incluir viewport móvel/desktop e tecnologia assistiva.

### Comandos

```bash
(cd backend && pnpm test)
(cd backend && pnpm test:integration)
(cd backend && pnpm build)
(cd frontend && pnpm test)
(cd frontend && pnpm build)
```

`pnpm test:integration` só conta como validado quando rodar com `TEST_DATABASE_URL` seguro e migrations aplicadas; uma execução ignorada por falta dessa variável não comprova integração. As migrations e os testes HTTP foram executados em banco descartável; a revisão manual em navegador/leitor de tela continua indicada.

## Recuperação de senha

- [x] A opção **Esqueci minha senha** aparece somente no modo de login e abre um formulário de e-mail.
- [x] Para um e-mail válido, a solicitação responde sempre da mesma forma, exista ou não uma conta. Há limite por IP e intervalo mínimo entre envios para a mesma conta.
- [x] O link enviado ao e-mail atual contém token aleatório de uso único, com hash armazenado no banco e expiração em 30 minutos. A tela remove o token da URL e usa política de referência `no-referrer`.
- [x] A redefinição exige senha forte e confirmação no frontend; o backend valida a senha, consome o token e grava o hash na mesma transação. Tokens expirados ou reutilizados são rejeitados.
- [x] Depois da redefinição, todas as sessões anteriores deixam de funcionar, a pessoa retorna ao login e recebe um aviso por e-mail. A rota antiga de alteração direta no perfil foi removida.

## Pendências operacionais para produção

- Antes de publicar atrás de proxy reverso, configurar uma lista explícita de proxies confiáveis e validar que `X-Forwarded-For` fornecido pelo cliente não permite contornar a chave de rate limit.
- Antes de executar múltiplas réplicas, trocar o armazenamento em memória do rate limit por armazenamento compartilhado para que reinicializações ou réplicas diferentes não dividam/zerem o contador.
- Manter `JWT_SECRET` configurado em todos os ambientes, com pelo menos 32 bytes, sem registrar ou versionar seu valor.

## Estado atual identificado

- **Backend:** cadastro de doador, login, validação, persistência com bcrypt, JWT, `/auth/me`, middleware e rate limit estão implementados; existem testes unitários e de integração HTTP.
- **Frontend:** tela de login/cadastro, validação, feedback, integração com a API e persistência de token após login implementados.
- **Validação:** testes HTTP com PostgreSQL descartável executados; navegador e leitor de tela ainda pedem revisão manual.
