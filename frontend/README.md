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

As páginas ficam em `src/views`, as rotas em `src/router` e os stores do Pinia em `src/stores`.

## Padrão de componentes

Use a Composition API com `<script setup lang="ts">` nos componentes Vue. Para estado compartilhado, use setup stores do Pinia (`defineStore` com função). O comando `pnpm lint` verifica os componentes, e `pnpm build` também executa essa verificação.
