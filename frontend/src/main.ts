import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { Quasar } from 'quasar'
import { watch } from 'vue'
import '@quasar/extras/material-icons/material-icons.css'
import 'quasar/src/css/index.sass'
import './style.css'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { setUnauthorizedHandler } from './services/http-client'

const app = createApp(App)
const pinia = createPinia()
app.use(Quasar).use(pinia).use(router)
const auth = useAuthStore(pinia)
const redirectToLogin = () => {
  if (!router.currentRoute.value.meta.requiresAuth) return
  const returnTo = router.currentRoute.value.fullPath
  void router.replace({ name: 'login', query: { returnTo, reason: 'expired' } })
}
setUnauthorizedHandler((authorization) => {
  if (authorization !== `Bearer ${auth.token}`) return
  auth.logout()
  redirectToLogin()
})
watch(() => auth.user, (user, previous) => { if (previous && !user) redirectToLogin() })
app.config.errorHandler = (error) => {
  console.error('Erro inesperado na interface', error)
}
app.mount('#app')
