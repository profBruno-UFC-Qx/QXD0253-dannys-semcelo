# Frontend — Gestão de ONG

Aplicação Vue 3 com Vite, TypeScript, Vue Router, Pinia e Quasar.

## Requisitos

- Node.js 20.19+ ou 22.12+
- pnpm 12.8.1 (ative pelo Corepack com `corepack enable`)

## Desenvolvimento

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

O endereço local é exibido pelo Vite (normalmente `http://localhost:5173`).

## Build de produção

```bash
pnpm build
pnpm preview
```

## Autenticação e testes

Cadastro e login usam `/auth/cadastro` e `/auth/login`; a validação de sessão usa `/auth/me`, sempre pelo proxy configurado no Vite e no Nginx. Após o cadastro, a pessoa segue para o modo de login; somente um login bem-sucedido armazena o JWT na store Pinia e em `localStorage`. Ao abrir ou recarregar a aplicação, a store valida o token em `/auth/me`; eventos de `storage` sincronizam login e logout entre guias. A sessão permanece até o logout ou a expiração do JWT. O logout limpa a sessão compartilhada e redireciona à página inicial. A guarda de rotas fica em `src/router`.

O link **Esqueci minha senha** no login abre a solicitação de redefinição. O e-mail contém um link de uso único; após definir e confirmar a nova senha, a pessoa volta ao login. A tela de perfil permite editar nome, e-mail e dados complementares.

```bash
pnpm test
```

Os testes cobrem validações do formulário, operações da store de autenticação e o guard de navegação. Critérios e plano ponta a ponta de cadastro/login estão em [`../docs/criterios-de-aceite-login.md`](../docs/criterios-de-aceite-login.md); critérios e limites da autorização no backend estão em [`../docs/criterios-de-aceite-autorizacao.md`](../docs/criterios-de-aceite-autorizacao.md).

As páginas ficam em `src/views`, as rotas em `src/router` e os stores do Pinia em `src/stores`.

## Padrão de componentes

Use a Composition API com `<script setup lang="ts">` nos componentes Vue. Para estado compartilhado, use setup stores do Pinia (`defineStore` com função). O comando `pnpm lint` verifica os componentes, e `pnpm build` também executa essa verificação.
