<script setup lang="ts">
import { useAppStore } from './stores/app'

const app = useAppStore()
</script>

<template>
  <q-layout view="hHh Lpr fFf">
    <q-header elevated class="bg-primary text-white">
      <q-toolbar>
        <q-btn flat dense round icon="menu" aria-label="Abrir menu" @click="app.toggleDrawer" />
        <q-toolbar-title>Gestão de ONG</q-toolbar-title>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="app.drawerOpen" show-if-above bordered>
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
      </q-list>
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>
  </q-layout>
</template>
