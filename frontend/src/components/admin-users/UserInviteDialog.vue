<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { userRoles, type UserRole } from '../../types/auth'
import { userRoleDescriptions, userRoleLabels } from '../../views/admin-users'

const props = defineProps<{
  modelValue: boolean
  busy: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submit: [payload: {
    name: string
    email: string
    phone: string
    role: UserRole
    reason: string
    currentPassword?: string
  }]
}>()

const form = reactive({
  name: '',
  email: '',
  phone: '',
  role: 'VOLUNTARIO' as UserRole,
  reason: '',
  currentPassword: '',
})
const showPassword = ref(false)
const requiresAdminPassword = computed(() => form.role === 'ADMINISTRADOR')
const roleOptions = userRoles.map((role) => ({ label: userRoleLabels[role], value: role }))

watch(() => props.modelValue, (open) => {
  if (!open) return
  form.name = ''
  form.email = ''
  form.phone = ''
  form.role = 'VOLUNTARIO'
  form.reason = ''
  form.currentPassword = ''
  showPassword.value = false
})

function handleSubmit() {
  emit('submit', {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    role: form.role,
    reason: form.reason.trim(),
    ...(requiresAdminPassword.value ? { currentPassword: form.currentPassword } : {}),
  })
}
</script>

<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card class="user-modal">
      <q-card-section class="modal-header">
        <div class="modal-icon">
          <q-icon name="person_add" size="1.5rem" aria-hidden="true" />
        </div>
        <div>
          <h2>Convidar novo usuário</h2>
          <p>Enviaremos um link seguro para que a pessoa defina sua própria senha e ative o acesso.</p>
        </div>
      </q-card-section>

      <q-separator />

      <q-card-section>
        <q-banner v-if="error" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
          {{ error }}
        </q-banner>

        <q-form id="invite-user-form" class="modal-form" @submit.prevent="handleSubmit">
          <q-input
            v-model="form.name"
            outlined
            label="Nome completo *"
            maxlength="255"
            required
            :disable="busy"
          />

          <div class="modal-grid">
            <q-input
              v-model="form.email"
              outlined
              type="email"
              label="E-mail *"
              maxlength="255"
              required
              :disable="busy"
            />
            <q-input
              v-model="form.phone"
              outlined
              label="Telefone com DDD (opcional)"
              placeholder="(88) 99999-0000"
              maxlength="20"
              :disable="busy"
            />
          </div>

          <q-select
            v-model="form.role"
            outlined
            emit-value
            map-options
            :options="roleOptions"
            label="Papel inicial *"
            :disable="busy"
          />

          <div class="role-hint" role="note">
            <q-icon name="info" size="1.15rem" aria-hidden="true" />
            <span>{{ userRoleDescriptions[form.role] }}</span>
          </div>

          <q-input
            v-model="form.reason"
            outlined
            label="Motivo / observação para auditoria (opcional)"
            maxlength="500"
            :disable="busy"
          />

          <q-input
            v-if="requiresAdminPassword"
            v-model="form.currentPassword"
            outlined
            required
            :type="showPassword ? 'text' : 'password'"
            label="Confirme sua senha de administrador *"
            hint="Obrigatório ao conceder acesso de Administrador."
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
        </q-form>
      </q-card-section>

      <q-card-actions align="right" class="modal-actions">
        <q-btn flat no-caps label="Cancelar" :disable="busy" @click="emit('update:modelValue', false)" />
        <q-btn
          unelevated
          no-caps
          color="secondary"
          icon="send"
          label="Enviar convite"
          type="submit"
          form="invite-user-form"
          :loading="busy"
          :disable="busy"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.user-modal {
  width: min(36rem, 96vw);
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
  background: #dee9fc;
  color: var(--q-primary);
}

.modal-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
}

.modal-header p {
  margin: 4px 0 0;
  color: var(--campaign-muted);
  font-size: 14px;
  line-height: 1.45;
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.modal-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.role-hint {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px;
  border-radius: 10px;
  background: #eff4ff;
  color: var(--campaign-text);
  font-size: 13px;
  line-height: 1.45;
}

.role-hint .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--q-primary);
}

.modal-actions {
  padding: 12px 16px 16px;
}

.modal-actions .q-btn {
  min-height: 44px;
  padding: 0 18px;
  border-radius: 10px;
}

@media (max-width: 599px) {
  .modal-grid {
    grid-template-columns: 1fr;
  }
}
</style>
