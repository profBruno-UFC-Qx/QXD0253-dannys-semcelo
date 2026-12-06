import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import type { UserRole } from '../types/auth'
import { createAuthGuard } from './auth-guard'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    roles?: UserRole[]
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', component: () => import('../views/HomeView.vue') },
    {
      path: '/campanhas/:id',
      name: 'campaign-detail',
      component: () => import('../views/CampaignDetailView.vue'),
    },
    {
      path: '/campanhas/:id/agendar',
      name: 'campaign-schedule',
      component: () => import('../views/ScheduleCollectionView.vue'),
      meta: { requiresAuth: true, roles: ['DOADOR'] },
    },
    { path: '/agendamentos', alias: ['/admin/agendamentos'], name: 'schedule-management', component: () => import('../views/ScheduleManagementView.vue'), meta: { requiresAuth: true, roles: ['ADMINISTRADOR', 'VOLUNTARIO'] } },
    { path: '/sobre', name: 'about', component: () => import('../views/AboutView.vue') },
    { path: '/historico', name: 'donor-history', component: () => import('../views/DonorHistoryView.vue'), meta: { requiresAuth: true, roles: ['DOADOR'] } },
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },
    { path: '/esqueci-senha', name: 'forgot-password', component: () => import('../views/ForgotPasswordView.vue') },
    { path: '/redefinir-senha', name: 'reset-password', component: () => import('../views/ResetPasswordView.vue') },
    {
      path: '/confirmar-email',
      name: 'email-confirmation',
      component: () => import('../views/EmailConfirmationView.vue'),
    },
    {
      path: '/perfil',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/estoque',
      name: 'inventory',
      component: () => import('../views/InventoryView.vue'),
      meta: { requiresAuth: true, roles: ['ADMINISTRADOR', 'VOLUNTARIO'] },
    },
    { path: '/403', name: 'forbidden', component: () => import('../views/ForbiddenView.vue') },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('../views/AdminView.vue'),
      meta: { requiresAuth: true, roles: ['ADMINISTRADOR'] },
    },
    {
      path: '/admin/usuarios',
      name: 'admin-users',
      component: () => import('../views/AdminUsersView.vue'),
      meta: { requiresAuth: true, roles: ['ADMINISTRADOR'] },
    },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue') },
  ],
})

router.beforeEach(createAuthGuard(() => useAuthStore()))

export default router
