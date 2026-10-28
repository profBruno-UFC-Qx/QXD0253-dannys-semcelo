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
const isAdminPage = computed(() => route.path.startsWith('/admin'))
const isDetailPage = computed(() => route.name === 'campaign-detail')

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
    <q-header v-if="!isAuthenticationPage && !isAdminPage && !isDetailPage" class="public-header gt-sm">
      <q-toolbar class="public-toolbar">
        <router-link to="/" class="public-brand">Quero Doar</router-link>
        <nav class="public-links" aria-label="Navegação principal">
          <router-link to="/" class="public-link" :class="{ 'public-link-active': route.path === '/' }">Mural</router-link>
          <router-link to="/sobre" class="public-link" :class="{ 'public-link-active': route.path === '/sobre' }">Sobre</router-link>
          <router-link v-if="auth.user" to="/perfil" class="public-link" :class="{ 'public-link-active': route.path === '/perfil' }">Perfil</router-link>
          <router-link v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" class="public-link">Gestão</router-link>
        </nav>
        <div class="public-actions">
          <q-btn v-if="auth.user" flat round icon="account_circle" aria-label="Abrir menu da conta">
            <q-menu>
              <q-list style="min-width: 160px">
                <q-item clickable v-close-popup to="/perfil"><q-item-section>Meu perfil</q-item-section></q-item>
                <q-item clickable v-close-popup @click="logout"><q-item-section>Sair</q-item-section></q-item>
              </q-list>
            </q-menu>
          </q-btn>
          <q-btn v-else flat round icon="account_circle" aria-label="Entrar ou cadastrar" to="/login" />
        </div>
      </q-toolbar>
    </q-header>

    <q-header v-if="isAdminPage" class="admin-mobile-header lt-md">
      <q-toolbar>
        <q-btn flat round icon="menu" aria-label="Abrir menu administrativo" @click="app.toggleDrawer" />
        <q-toolbar-title>Gestão de campanhas</q-toolbar-title>
      </q-toolbar>
    </q-header>

    <q-drawer v-if="isAdminPage" v-model="app.drawerOpen" show-if-above bordered class="admin-drawer">
      <q-list>
        <q-item-label header class="admin-drawer-brand">Quero Doar</q-item-label>
        <q-item-label header>Administração</q-item-label>
        <q-item clickable v-ripple to="/admin" exact>
          <q-item-section avatar><q-icon name="campaign" /></q-item-section>
          <q-item-section>Campanhas</q-item-section>
        </q-item>
        <q-item clickable v-ripple to="/" exact>
          <q-item-section avatar><q-icon name="view_quilt" /></q-item-section>
          <q-item-section>Ver mural</q-item-section>
        </q-item>
        <q-item clickable v-ripple to="/sobre">
          <q-item-section avatar><q-icon name="info" /></q-item-section>
          <q-item-section>Sobre</q-item-section>
        </q-item>
        <q-item v-if="auth.user" clickable v-ripple to="/perfil">
          <q-item-section avatar><q-icon name="manage_accounts" /></q-item-section>
          <q-item-section>Meu perfil</q-item-section>
        </q-item>
        <q-item clickable v-ripple @click="logout">
          <q-item-section avatar><q-icon name="logout" /></q-item-section>
          <q-item-section>Sair</q-item-section>
        </q-item>
      </q-list>
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>

    <q-footer v-if="!isAuthenticationPage && !isAdminPage && !isDetailPage" class="app-mobile-nav lt-md">
      <nav aria-label="Navegação principal">
        <q-tabs no-caps align="justify" active-color="primary" indicator-color="transparent">
          <q-route-tab to="/" exact icon="view_quilt" label="Mural" />
          <q-route-tab to="/sobre" icon="info" label="Sobre" />
          <q-route-tab v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" icon="admin_panel_settings" label="Gestão" />
          <q-tab v-else-if="auth.user" icon="person" label="Conta" aria-label="Abrir menu da conta">
            <q-menu>
              <q-list style="min-width: 160px">
                <q-item clickable v-close-popup to="/perfil"><q-item-section>Meu perfil</q-item-section></q-item>
                <q-item clickable v-close-popup @click="logout"><q-item-section>Sair</q-item-section></q-item>
              </q-list>
            </q-menu>
          </q-tab>
          <q-route-tab v-else to="/login" icon="person" label="Entrar" />
        </q-tabs>
      </nav>
    </q-footer>
  </q-layout>
</template>

<style scoped>
.public-header { background: var(--campaign-surface); color: var(--campaign-text); box-shadow: var(--campaign-shadow); }
.public-toolbar { max-width: 1280px; min-height: 72px; margin: 0 auto; padding: 0 32px; }
.public-brand { color: var(--q-secondary); font-size: 24px; font-weight: 700; text-decoration: none; }
.public-links { display: flex; align-items: stretch; gap: 32px; height: 72px; margin: 0 auto; }
.public-link { display: flex; align-items: center; border-bottom: 2px solid transparent; color: var(--campaign-muted); font-size: 14px; font-weight: 500; text-decoration: none; }
.public-link:hover, .public-link-active { border-bottom-color: var(--q-primary); color: var(--q-primary); font-weight: 700; }
.public-actions { color: var(--q-primary); }
.public-actions .q-btn { width: 48px; height: 48px; }
.admin-mobile-header { background: var(--q-primary); color: #fff; }
.admin-drawer { background: #fff; }
.admin-drawer-brand { padding: 24px 16px; color: var(--q-secondary); font-size: 24px; font-weight: 700; }
.app-mobile-nav { border-radius: 16px 16px 0 0; background: var(--campaign-surface); box-shadow: 0 -4px 12px rgb(0 0 0 / 5%); color: var(--campaign-muted); }
.app-mobile-nav :deep(.q-tab) { min-height: 72px; }
.app-mobile-nav :deep(.q-tab--active .q-tab__content) { padding: 4px 16px; border-radius: 999px; background: #1e40af; color: #fff; }
</style>
