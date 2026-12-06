<script setup lang="ts">
import { computed, nextTick, onMounted } from 'vue'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import { useRoute, useRouter } from 'vue-router'

const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const isAuthenticationPage = computed(() => ['/login', '/esqueci-senha', '/redefinir-senha'].includes(route.path))
const isAdminPage = computed(() => route.name !== 'not-found' && (route.path.startsWith('/admin') || route.path === '/estoque' || route.path.startsWith('/agendamentos')))
const isDetailPage = computed(() => route.name === 'campaign-detail' || route.name === 'campaign-schedule')

onMounted(() => {
  void auth.restoreSession().catch(() => undefined)
})

async function logout() {
  auth.logout()
  await router.replace('/')
}

async function openCampaigns(action: 'create' | 'search') {
  if (route.path !== '/admin') await router.push('/admin')
  await nextTick()
  if (action === 'create') app.requestCreateCampaign()
  else app.focusAdminSearch()
}
</script>

<template>
  <q-layout :view="isAdminPage ? 'lHh Lpr fFf' : 'hHh Lpr fFf'">
    <q-header v-if="!isAuthenticationPage && !isAdminPage && !isDetailPage" class="public-header gt-sm">
      <q-toolbar class="public-toolbar">
        <router-link to="/" class="public-brand">Quero Doar</router-link>
        <nav class="public-links" aria-label="Navegação principal">
          <router-link to="/" class="public-link" :class="{ 'public-link-active': route.path === '/' }">Mural</router-link>
          <router-link to="/sobre" class="public-link" :class="{ 'public-link-active': route.path === '/sobre' }">Sobre</router-link>
          <router-link v-if="auth.user" to="/perfil" class="public-link" :class="{ 'public-link-active': route.path === '/perfil' }">Perfil</router-link>
          <router-link v-if="auth.user?.role === 'DOADOR'" to="/historico" class="public-link" :class="{ 'public-link-active': route.path === '/historico' }">Histórico</router-link>
          <router-link v-if="['ADMINISTRADOR', 'VOLUNTARIO'].includes(auth.user?.role ?? '')" to="/estoque" class="public-link" :class="{ 'public-link-active': route.path === '/estoque' }">Estoque</router-link>
          <router-link v-if="['ADMINISTRADOR', 'VOLUNTARIO'].includes(auth.user?.role ?? '')" to="/agendamentos" class="public-link">Agendamentos</router-link>
          <router-link v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" class="public-link" :class="{ 'public-link-active': route.path === '/admin' }">Gestão</router-link>
        </nav>
        <div class="public-actions">
          <q-btn v-if="auth.user" flat round icon="account_circle" aria-label="Abrir menu da conta">
            <q-menu>
              <q-list style="min-width: 160px">
                <q-item clickable v-close-popup to="/perfil"><q-item-section>Meu perfil</q-item-section></q-item>
                <q-item v-if="auth.user?.role === 'DOADOR'" clickable v-close-popup to="/historico"><q-item-section>Histórico</q-item-section></q-item>
                <q-item clickable v-close-popup @click="logout"><q-item-section>Sair</q-item-section></q-item>
              </q-list>
            </q-menu>
          </q-btn>
          <q-btn v-else flat round icon="account_circle" aria-label="Entrar ou cadastrar" to="/login" />
        </div>
      </q-toolbar>
    </q-header>

    <q-header v-if="isAdminPage" class="admin-header">
      <q-toolbar class="admin-toolbar">
        <q-btn flat round icon="menu" aria-label="Abrir menu administrativo" class="lt-md" @click="app.toggleDrawer" />
        <div class="admin-topbar-location"><q-icon name="location_on" size="1.25rem" aria-hidden="true" class="gt-xs" /><span class="gt-xs">Polo Quixadá / Sertão Central</span><span class="lt-sm">{{ route.name === 'schedule-management' ? 'Agendamentos' : route.path === '/estoque' ? 'Estoque' : 'Campanhas' }}</span></div>
        <q-space />
        <q-btn v-if="route.path === '/admin'" flat round icon="search" aria-label="Buscar campanhas" @click="app.focusAdminSearch" />
        <q-btn flat round icon="person" aria-label="Meu perfil" to="/perfil" class="admin-account" />
      </q-toolbar>
    </q-header>

    <q-drawer v-if="isAdminPage" v-model="app.drawerOpen" show-if-above bordered :width="288" class="admin-drawer">
      <div class="admin-drawer-layout">
        <div>
          <div class="admin-drawer-brand"><span class="admin-brand-icon"><q-icon name="diversity_1" size="1.5rem" /></span><span><strong>Gestão Quixadá</strong><small>{{ auth.user?.role === 'ADMINISTRADOR' ? 'Administrador' : 'Voluntário' }}</small></span></div>
          <nav class="admin-nav" aria-label="Navegação administrativa">
            <router-link v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" class="admin-nav-link" :class="{ 'admin-nav-active': route.path === '/admin' }" :aria-current="route.path === '/admin' ? 'page' : undefined"><q-icon name="volunteer_activism" size="1.25rem" />Campanhas</router-link>
            <router-link to="/agendamentos" class="admin-nav-link" :class="{ 'admin-nav-active': route.name === 'schedule-management' }"><q-icon name="calendar_month" />Agendamentos</router-link>
            <router-link to="/estoque" class="admin-nav-link" :class="{ 'admin-nav-active': route.path === '/estoque' }" :aria-current="route.path === '/estoque' ? 'page' : undefined"><q-icon name="inventory_2" size="1.25rem" />Estoque</router-link>
            <button v-if="auth.user?.role === 'ADMINISTRADOR'" type="button" class="admin-nav-link" @click="openCampaigns('search')"><q-icon name="search" size="1.25rem" />Buscar campanhas</button>
            <router-link to="/" class="admin-nav-link"><q-icon name="view_quilt" size="1.25rem" />Ver mural</router-link>
            <router-link to="/sobre" class="admin-nav-link"><q-icon name="info" size="1.25rem" />Sobre o projeto</router-link>
            <router-link to="/perfil" class="admin-nav-link"><q-icon name="manage_accounts" size="1.25rem" />Meu perfil</router-link>
          </nav>
        </div>
        <div class="admin-drawer-bottom">
          <q-btn v-if="auth.user?.role === 'ADMINISTRADOR'" unelevated color="secondary" icon="add_circle" label="Nova Campanha" no-caps class="full-width" @click="openCampaigns('create')" />
          <div class="admin-user"><span class="admin-user-icon"><q-icon name="person" /></span><span>Conecta Sertão<small>Quixadá, CE</small></span></div>
          <button type="button" class="admin-logout" @click="logout"><q-icon name="logout" /> Sair</button>
        </div>
      </div>
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>

    <q-footer v-if="!isAuthenticationPage && !isAdminPage && !isDetailPage" class="app-mobile-nav lt-md">
      <nav aria-label="Navegação principal">
        <q-tabs no-caps align="justify" active-color="primary" indicator-color="transparent">
          <q-route-tab to="/" exact icon="view_quilt" label="Mural" />
          <q-route-tab to="/sobre" icon="info" label="Sobre" />
          <q-route-tab v-if="['ADMINISTRADOR', 'VOLUNTARIO'].includes(auth.user?.role ?? '')" to="/estoque" icon="inventory_2" label="Estoque" />
          <q-route-tab v-if="['ADMINISTRADOR', 'VOLUNTARIO'].includes(auth.user?.role ?? '')" to="/agendamentos" icon="calendar_month" label="Agendamentos" />
          <q-route-tab v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" icon="admin_panel_settings" label="Gestão" />
          <q-tab v-else-if="auth.user" icon="person" label="Conta" aria-label="Abrir menu da conta">
            <q-menu>
              <q-list style="min-width: 160px">
                <q-item clickable v-close-popup to="/perfil"><q-item-section>Meu perfil</q-item-section></q-item>
                <q-item v-if="auth.user?.role === 'DOADOR'" clickable v-close-popup to="/historico"><q-item-section>Histórico</q-item-section></q-item>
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
.admin-header { background: rgb(255 255 255 / 94%); color: var(--campaign-text); box-shadow: 0 1px 8px rgb(0 0 0 / 4%); backdrop-filter: blur(12px); }
.admin-toolbar { min-height: 64px; padding: 0 32px; gap: 8px; }
.admin-topbar-location { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; letter-spacing: .03em; }
.admin-account { background: var(--q-primary); color: #fff; }
.admin-drawer { background: #fff; }
.admin-drawer :deep(.q-drawer__content) { height: 100%; }
.admin-drawer-layout { display: flex; min-height: 100%; flex-direction: column; justify-content: space-between; padding: 24px; }
.admin-drawer-brand { display: flex; align-items: center; gap: 12px; margin-bottom: 32px; }
.admin-brand-icon { display: grid; width: 40px; height: 40px; place-items: center; border-radius: 10px; background: var(--q-primary); color: #fff; }
.admin-drawer-brand strong, .admin-drawer-brand small { display: block; }
.admin-drawer-brand strong { color: var(--q-primary); font-size: 20px; line-height: 24px; }
.admin-drawer-brand small { color: var(--campaign-muted); font-size: 12px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.admin-nav { display: flex; flex-direction: column; gap: 4px; }
.admin-nav-link { display: flex; min-height: 48px; align-items: center; gap: 12px; width: 100%; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; color: var(--campaign-muted); font: inherit; font-size: 14px; text-align: left; text-decoration: none; cursor: pointer; }
.admin-nav-link:hover { background: var(--campaign-surface-low); }
.admin-nav-active, .admin-nav-active:hover { background: #1e40af; color: #fff; }
.admin-drawer-bottom { display: flex; flex-direction: column; gap: 16px; }
.admin-drawer-bottom .q-btn { min-height: 48px; border-radius: 12px; }
.admin-user { display: flex; align-items: center; gap: 12px; font-size: 14px; }
.admin-user small { display: block; color: var(--campaign-muted); font-size: 12px; }
.admin-user-icon { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 50%; background: var(--q-primary); color: #fff; }
.admin-logout { align-self: flex-start; display: flex; align-items: center; gap: 8px; border: 0; background: transparent; color: var(--campaign-muted); font: inherit; cursor: pointer; }
@media (max-width: 1023px) { .admin-toolbar { padding: 0 16px; } }
.app-mobile-nav { border-radius: 16px 16px 0 0; background: var(--campaign-surface); box-shadow: 0 -4px 12px rgb(0 0 0 / 5%); color: var(--campaign-muted); }
.app-mobile-nav :deep(.q-tab) { min-height: 72px; }
.app-mobile-nav :deep(.q-tab--active .q-tab__content) { padding: 4px 16px; border-radius: 999px; background: #1e40af; color: #fff; }
</style>
