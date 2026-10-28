<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import { useRoute, useRouter } from 'vue-router'

const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const isAuthenticationPage = computed(() => ['/login', '/esqueci-senha', '/redefinir-senha'].includes(route.path))

onMounted(() => {
  void auth.restoreSession().catch(() => undefined)
})

async function logout() {
  auth.logout()
  await router.replace('/')
}
</script>

<template>
  <q-layout view="hHh Lpr fFf">
    <q-header v-if="!isAuthenticationPage" class="bg-white text-dark app-header">
      <q-toolbar class="app-toolbar">
        <q-btn flat dense round icon="menu" aria-label="Abrir menu" @click="app.toggleDrawer" />
        <q-toolbar-title class="app-brand">Conecta <span>Sertão</span></q-toolbar-title>
        <q-btn flat label="Campanhas" to="/" class="app-top-link gt-xs" />
        <q-btn v-if="auth.user?.role === 'ADMINISTRADOR'" flat label="Gestão" to="/admin" class="app-top-link gt-xs" />
        <q-btn
          v-if="auth.user"
          flat
          label="Sair"
          aria-label="Sair da conta"
          @click="logout"
        />
        <q-btn v-else flat label="Entrar" to="/login" />
      </q-toolbar>
    </q-header>

    <q-drawer v-if="!isAuthenticationPage" v-model="app.drawerOpen" show-if-above bordered>
      <q-list>
        <q-item-label header>Navegação</q-item-label>
        <q-item clickable v-ripple to="/" exact>
          <q-item-section avatar><q-icon name="home" /></q-item-section>
          <q-item-section>Início</q-item-section>
        </q-item>
        <q-item clickable v-ripple to="/sobre">
          <q-item-section avatar><q-icon name="info" /></q-item-section>
          <q-item-section>Sobre</q-item-section>
        </q-item>
        <q-item v-if="auth.user" clickable v-ripple to="/perfil">
          <q-item-section avatar><q-icon name="manage_accounts" /></q-item-section>
          <q-item-section>Meu perfil</q-item-section>
        </q-item>
        <q-item
          v-if="auth.user?.role === 'ADMINISTRADOR'"
          clickable
          v-ripple
          to="/admin"
        >
          <q-item-section avatar><q-icon name="admin_panel_settings" /></q-item-section>
          <q-item-section>Administração</q-item-section>
        </q-item>
      </q-list>
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>

    <q-footer v-if="!isAuthenticationPage" class="app-mobile-nav lt-sm">
      <nav aria-label="Navegação principal">
        <q-tabs no-caps align="justify" active-color="primary" indicator-color="primary">
          <q-route-tab to="/" exact icon="campaign" label="Campanhas" />
          <q-route-tab to="/sobre" icon="info" label="Sobre" />
          <q-route-tab v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" icon="admin_panel_settings" label="Gestão" />
          <q-route-tab v-else-if="auth.user" to="/perfil" icon="person" label="Perfil" />
        </q-tabs>
      </nav>
    </q-footer>
  </q-layout>
</template>

<style scoped>
.app-header { border-bottom: 1px solid #d9e3f6; }
.app-toolbar { max-width: 1264px; min-height: 72px; margin: 0 auto; padding: 0 32px; gap: 8px; }
.app-brand { color: #00288e; font-size: 1.2rem; font-weight: 700; letter-spacing: -0.03em; }
.app-brand span { color: #9d4300; }
.app-top-link { color: #444653; }
.app-mobile-nav { border-top: 1px solid #d9e3f6; background: #fff; color: #444653; }
.app-mobile-nav :deep(.q-tab) { min-height: 64px; }
@media (max-width: 599px) { .app-toolbar { min-height: 64px; padding: 0 16px; } }
</style>
