<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AdminUser } from '../../types/admin-user'
import { userRoles, type UserRole } from '../../types/auth'
import { userRoleDescriptions, userRoleLabels } from '../../views/admin-users'

const props = defineProps<{
  modelValue: boolean
  user: AdminUser | null
  busy: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submit: [payload: { role: UserRole; reason: string; currentPassword?: string }]
}>()

const selectedRole = ref<UserRole>('VOLUNTARIO')
const reason = ref('')
const currentPassword = ref('')
const showPassword = ref(false)

const roleOptions = userRoles.map((role) => ({ label: userRoleLabels[role], value: role }))
const isUnchanged = computed(() => props.user?.role === selectedRole.value)
const requiresAdminPassword = computed(() => selectedRole.value === 'ADMINISTRADOR' && props.user?.role !== 'ADMINISTRADOR')

watch([() => props.modelValue, () => props.user], ([open, target]) => {
  if (!open || !target) return
  selectedRole.value = target.role
  reason.value = ''
  currentPassword.value = ''
  showPassword.value = false
})

function handleSubmit() {
  if (isUnchanged.value) return
  emit('submit', {
    role: selectedRole.value,
    reason: reason.value.trim(),
    ...(requiresAdminPassword.value ? { currentPassword: currentPassword.value } : {}),
  })
}
</script>

<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="user" class="user-modal">
      <q-card-section class="modal-header">
        <div class="modal-icon">
          <q-icon name="admin_panel_settings" size="1.5rem" aria-hidden="true" />
        </div>
        <div>
          <h2>Alterar papel de acesso</h2>
          <p><strong>{{ user.name }}</strong> · {{ user.email }}</p>
        </div>
      </q-card-section>

      <q-separator />

      <q-card-section>
        <q-banner v-if="error" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
          {{ error }}
        </q-banner>

        <div class="role-transition q-mb-md">
          <span class="role-pill">{{ userRoleLabels[user.role] }}</span>
          <q-icon name="arrow_forward" size="1.15rem" aria-hidden="true" />
          <span class="role-pill role-pill-next">{{ userRoleLabels[selectedRole] }}</span>
        </div>

        <q-form id="change-role-form" class="modal-form" @submit.prevent="handleSubmit">
          <q-select
            v-model="selectedRole"
            outlined
            emit-value
            map-options
            :options="roleOptions"
            label="Novo papel *"
            :disable="busy"
          />

          <div class="role-hint" role="note">
            <q-icon name="verified_user" size="1.15rem" aria-hidden="true" />
            <span>{{ userRoleDescriptions[selectedRole] }}</span>
          </div>

          <q-input
            v-model="reason"
            outlined
            label="Motivo da alteração (opcional)"
            maxlength="500"
            :disable="busy"
          />

          <q-input
            v-if="requiresAdminPassword"
            v-model="currentPassword"
            outlined
            required
            :type="showPassword ? 'text' : 'password'"
            label="Confirme sua senha de administrador *"
            hint="Obrigatório ao promover uma conta para Administrador."
            autocomplete="current-password"
            :disable="busy"
          >
            <template #append>
              <q-btn
                flat
                round
                dense
                type="button"
                :icon="showPassword ? 'visibility' : 'visibility_off'"
                :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                @click="showPassword = !showPassword"
              />
            </template>
          </q-input>

          <p class="session-note">
            <q-icon name="security" size="1rem" aria-hidden="true" />
            Ao confirmar, todas as sessões ativas deste usuário serão revogadas imediatamente.
          </p>
        </q-form>
      </q-card-section>

      <q-card-actions align="right" class="modal-actions">
        <q-btn flat no-caps label="Cancelar" :disable="busy" @click="emit('update:modelValue', false)" />
        <q-btn
          unelevated
          no-caps
          color="primary"
          label="Confirmar alteração"
          type="submit"
          form="change-role-form"
          :loading="busy"
          :disable="busy || isUnchanged"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.user-modal {
  width: min(34rem, 96vw);
  border-radius: 16px;
}

.modal-header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.modal-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: none;
  place-items: center;
  border-radius: 12px;
  background: #fff0dc;
  color: #9d4300;
}

.modal-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.modal-header p {
  margin: 4px 0 0;
  color: var(--campaign-muted);
  font-size: 14px;
}

.role-transition {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 12px;
  border-radius: 12px;
  background: #f8f9ff;
}

.role-pill {
  padding: 6px 12px;
  border-radius: 999px;
  background: #e6eeff;
  color: var(--campaign-muted);
  font-size: 13px;
  font-weight: 600;
}

.role-pill-next {
  background: var(--q-primary);
  color: #fff;
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.role-hint {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px;
  border-radius: 10px;
  background: #eff4ff;
  font-size: 13px;
  line-height: 1.45;
}

.role-hint .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--q-primary);
}

.session-note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--campaign-muted);
  font-size: 12px;
}

.modal-actions {
  padding: 12px 16px 16px;
}

.modal-actions .q-btn {
  min-height: 44px;
  padding: 0 18px;
  border-radius: 10px;
}
</style>
