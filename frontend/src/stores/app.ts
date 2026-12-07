import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useAppStore = defineStore('app', () => {
  const drawerOpen = ref(false)
  const createCampaignRequest = ref(0)
  const focusAdminSearchRequest = ref(0)

  function toggleDrawer() {
    drawerOpen.value = !drawerOpen.value
  }

  function requestCreateCampaign() {
    createCampaignRequest.value += 1
  }

  function focusAdminSearch() {
    focusAdminSearchRequest.value += 1
  }

  return { drawerOpen, toggleDrawer, createCampaignRequest, focusAdminSearchRequest, requestCreateCampaign, focusAdminSearch }
})
