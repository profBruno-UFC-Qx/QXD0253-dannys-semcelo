<script setup lang="ts">
import { reactive, watch } from 'vue'
import type { AdminUser } from '../../types/admin-user'

const props = defineProps<{
  modelValue: boolean
  user: AdminUser | null
  busy: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submit: [payload: { name: string; phone: string; reason: string }]
}>()

const form = reactive({
  name: '',
  phone: '',
  reason: '',
})

watch([() => props.modelValue, () => props.user], ([open, target]) => {
  if (!open || !target) return
  form.name = target.name
  form.phone = target.phone ?? ''
  form.reason = ''
})

function handleSubmit() {
  emit('submit', {
    name: form.name.trim(),
    phone: form.phone.trim(),
    reason: form.reason.trim(),
  })
}
</script>

<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="user" class="user-modal">
      <q-card-section class="modal-header">
        <div class="modal-icon">
          <q-icon name="edit" size="1.5rem" aria-hidden="true" />
        </div>
        <div>
          <h2>Editar dados do usuário</h2>
          <p>{{ user.email }} · O e-mail só pode ser alterado pelo próprio titular com confirmação.</p>
        </div>
      </q-card-section>

      <q-separator />

      <q-card-section>
        <q-banner v-if="error" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
          {{ error }}
        </q-banner>

        <q-form id="edit-user-form" class="modal-form" @submit.prevent="handleSubmit">
          <q-input
            v-model="form.name"
            outlined
            label="Nome completo *"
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
          <q-input
            v-model="form.reason"
            outlined
            label="Motivo da correção (opcional)"
            maxlength="500"
            :disable="busy"
          />
        </q-form>
      </q-card-section>

      <q-card-actions align="right" class="modal-actions">
        <q-btn flat no-caps label="Cancelar" :disable="busy" @click="emit('update:modelValue', false)" />
        <q-btn
          unelevated
          no-caps
          color="primary"
          label="Salvar alterações"
          type="submit"
          form="edit-user-form"
          :loading="busy"
          :disable="busy"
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
  background: #dee9fc;
  color: var(--q-primary);
}

.modal-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.modal-header p {
  margin: 4px 0 0;
  color: var(--campaign-muted);
  font-size: 13px;
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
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
