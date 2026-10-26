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
    <q-header v-if="!isAuthenticationPage" elevated class="bg-primary text-white">
      <q-toolbar>
        <q-btn flat dense round icon="menu" aria-label="Abrir menu" @click="app.toggleDrawer" />
        <q-toolbar-title>Gestão de ONG</q-toolbar-title>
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
  </q-layout>
</template>
