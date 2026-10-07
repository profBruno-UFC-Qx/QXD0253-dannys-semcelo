import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useAppStore = defineStore('app', () => {
  const drawerOpen = ref(false)

  function toggleDrawer() {
    drawerOpen.value = !drawerOpen.value
  }

  return { drawerOpen, toggleDrawer }
})
