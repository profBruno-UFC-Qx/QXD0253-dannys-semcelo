<script setup lang="ts">
import { computed, nextTick, onMounted, watch } from 'vue'
import AccountMenu from './components/AccountMenu.vue'
import { getAccount } from './api/account'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import { useRoute, useRouter } from 'vue-router'

const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const isAuthenticationPage = computed(() => ['/login', '/esqueci-senha', '/redefinir-senha'].includes(route.path))
const isAdminPage = computed(() => route.name !== 'not-found' && (route.path.startsWith('/admin') || route.path === '/estoque' || route.path.startsWith('/agendamentos')))
watch(isAdminPage, (isManagement) => {
  document.title = isManagement ? 'Gestão Central' : 'Doação Central'
}, { immediate: true })

const canManage = computed(() => ['ADMINISTRADOR', 'VOLUNTARIO'].includes(auth.user?.role ?? ''))
const managementPath = computed(() => auth.user?.role === 'ADMINISTRADOR' ? '/admin' : '/estoque')

watch(() => auth.user, async (user) => {
  const token = auth.token
  if (!user || user.name || !token) return
  try {
    const account = await getAccount(token)
    if (auth.user === user && auth.token === token) auth.user.name = account.name
  } catch {
    // Keep navigation available if account details cannot be loaded.
  }
}, { immediate: true })

const isDetailPage = computed(() => route.name === 'campaign-detail' || route.name === 'campaign-schedule')

onMounted(() => {
  void auth.restoreSession().catch(() => undefined)
})

async function logout() {
  auth.logout()
  await router.replace('/')
}

async function createCampaign() {
  if (route.path !== '/admin') await router.push('/admin')
  await nextTick()
  app.requestCreateCampaign()
}
</script>

<template>
  <q-layout :view="isAdminPage ? 'lHh Lpr fFf' : 'hHh Lpr fFf'">
    <q-header v-if="!isAuthenticationPage && !isAdminPage && !isDetailPage" class="public-header">
      <q-toolbar class="public-toolbar">
        <router-link to="/" class="public-brand">Doação Central</router-link>
        <nav class="public-links gt-sm" aria-label="Navegação principal">
          <router-link to="/" class="public-link" :class="{ 'public-link-active': route.path === '/' }">Mural</router-link>
          <router-link to="/sobre" class="public-link" :class="{ 'public-link-active': route.path === '/sobre' }">Sobre</router-link>
          <router-link v-if="canManage" :to="managementPath" class="public-link">Gestão</router-link>
        </nav>
        <div class="public-actions">
          <AccountMenu />
        </div>
      </q-toolbar>
    </q-header>

    <q-drawer v-if="isAdminPage" v-model="app.drawerOpen" show-if-above bordered :width="288" class="admin-drawer">
      <div class="admin-drawer-layout">
        <div>
          <div class="admin-drawer-brand"><span class="admin-brand-icon"><q-icon name="diversity_1" size="1.5rem" /></span><span><strong>Gestão Central</strong><small>{{ auth.user?.role === 'ADMINISTRADOR' ? 'Administrador' : 'Voluntário' }}</small></span></div>
          <nav class="admin-nav" aria-label="Navegação administrativa">
            <router-link v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin" class="admin-nav-link" :class="{ 'admin-nav-active': route.path === '/admin' }" :aria-current="route.path === '/admin' ? 'page' : undefined"><q-icon name="volunteer_activism" size="1.25rem" />Campanhas</router-link>
            <router-link to="/estoque" class="admin-nav-link" :class="{ 'admin-nav-active': route.path === '/estoque' }" :aria-current="route.path === '/estoque' ? 'page' : undefined"><q-icon name="inventory_2" size="1.25rem" />Estoque</router-link>
            <router-link to="/agendamentos" class="admin-nav-link" :class="{ 'admin-nav-active': route.name === 'schedule-management' }"><q-icon name="calendar_month" />Agendamentos</router-link>
            <router-link v-if="auth.user?.role === 'ADMINISTRADOR'" to="/admin/usuarios" class="admin-nav-link" :class="{ 'admin-nav-active': route.path === '/admin/usuarios' }" :aria-current="route.path === '/admin/usuarios' ? 'page' : undefined"><q-icon name="manage_accounts" size="1.25rem" />Usuários e acesso</router-link>
            <router-link to="/" class="admin-nav-link"><q-icon name="arrow_back" size="1.25rem" />Voltar para Doação Central</router-link>
          </nav>
        </div>
        <div class="admin-drawer-bottom">
          <q-btn v-if="auth.user?.role === 'ADMINISTRADOR'" unelevated color="secondary" icon="add_circle" label="Nova Campanha" no-caps class="full-width" @click="createCampaign" />
          <router-link to="/perfil" class="admin-user" aria-label="Meu perfil"><span class="admin-user-icon"><q-icon name="person" /></span><span class="admin-user-details"><span class="admin-user-name">{{ auth.user?.name || 'Minha conta' }}</span><small>Meu perfil</small></span></router-link>
          <button type="button" class="admin-logout" @click="logout"><q-icon name="logout" /> Sair</button>
        </div>
      </div>
    </q-drawer>

    <q-page-container>
      <router-view />
      <q-page-sticky v-if="isAdminPage && !app.drawerOpen" position="bottom-right" :offset="[16, 16]" class="lt-md">
        <q-btn round color="primary" icon="menu" aria-label="Abrir menu de gestão" @click="app.toggleDrawer" />
      </q-page-sticky>
    </q-page-container>

    <q-footer v-if="!isAuthenticationPage && !isAdminPage && !isDetailPage" class="app-mobile-nav lt-md">
      <nav aria-label="Navegação principal">
        <q-tabs no-caps align="justify" active-color="primary" indicator-color="transparent">
          <q-route-tab to="/" exact icon="view_quilt" label="Mural" />
          <q-route-tab to="/sobre" icon="info" label="Sobre" />
          <q-route-tab v-if="canManage" :to="managementPath" icon="admin_panel_settings" label="Gestão" />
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
.public-actions { margin-left: auto; color: var(--q-primary); }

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
.admin-user { display: flex; align-items: center; gap: 12px; padding: 8px; border-radius: 8px; color: var(--campaign-text); font-size: 14px; text-decoration: none; }
.admin-user:hover, .admin-user:focus-visible { background: var(--campaign-surface-low); }
.admin-user-details { min-width: 0; }
.admin-user-name { display: block; overflow-wrap: anywhere; }
.admin-user small { display: block; color: var(--campaign-muted); font-size: 12px; }
.admin-user-icon { display: grid; width: 32px; height: 32px; flex-shrink: 0; place-items: center; border-radius: 50%; background: var(--q-primary); color: #fff; }
.admin-logout { align-self: flex-start; display: flex; align-items: center; gap: 8px; border: 0; background: transparent; color: var(--campaign-muted); font: inherit; cursor: pointer; }
.app-mobile-nav { border-radius: 16px 16px 0 0; background: var(--campaign-surface); box-shadow: 0 -4px 12px rgb(0 0 0 / 5%); color: var(--campaign-muted); }
.app-mobile-nav :deep(.q-tab) { min-height: 72px; }
.app-mobile-nav :deep(.q-tab--active .q-tab__content) { padding: 4px 16px; border-radius: 999px; background: #1e40af; color: #fff; }
@media (max-width: 1023px) {
  .public-toolbar { min-height: 64px; padding: 0 16px; gap: 12px; }
  .public-brand { font-size: 20px; white-space: nowrap; }
}
@media (max-width: 599px) {
  .public-brand { font-size: 18px; }
}
</style>
