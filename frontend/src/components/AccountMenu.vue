<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()

async function logout() {
  auth.logout()
  await router.replace('/')
}
</script>

<template>
  <q-btn v-if="auth.user" data-cy="account-menu-btn" flat no-caps class="account-menu" aria-label="Abrir menu da conta" aria-haspopup="menu">
    <q-icon name="account_circle" size="32px" />
    <span class="account-name" :title="auth.user.name">{{ auth.user.name || 'Minha conta' }}</span>
    <q-menu>
      <q-list style="min-width: 180px">
        <q-item data-cy="account-menu-profile" clickable v-close-popup to="/perfil"><q-item-section avatar><q-icon name="manage_accounts" /></q-item-section><q-item-section>Meu perfil</q-item-section></q-item>
        <q-item v-if="auth.user.role === 'DOADOR'" data-cy="account-menu-history" clickable v-close-popup to="/historico"><q-item-section avatar><q-icon name="history" /></q-item-section><q-item-section>Histórico</q-item-section></q-item>
        <q-separator />
        <q-item data-cy="account-menu-logout" clickable v-close-popup @click="logout"><q-item-section avatar><q-icon name="logout" /></q-item-section><q-item-section>Sair</q-item-section></q-item>
      </q-list>
    </q-menu>
  </q-btn>
  <q-btn v-else data-cy="account-login-btn" flat round icon="account_circle" aria-label="Entrar ou cadastrar" to="/login" />
</template>

<style scoped>
.account-menu { color: var(--q-primary); border-radius: 24px; }
.account-name { max-width: 200px; margin-left: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 599px) {
  .account-menu { padding: 4px 6px; }
  .account-name { max-width: 100px; font-size: 12px; }
}
</style>
