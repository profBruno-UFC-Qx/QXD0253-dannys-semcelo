<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AdminUser } from '../../types/admin-user'

const props = defineProps<{
  modelValue: boolean
  user: AdminUser | null
  busy: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submit: [payload: { active: boolean; reason: string }]
}>()

const reason = ref('')
const willDeactivate = computed(() => Boolean(props.user?.active))

watch([() => props.modelValue, () => props.user], ([open]) => {
  if (open) reason.value = ''
})

function handleSubmit() {
  if (!props.user) return
  emit('submit', { active: !props.user.active, reason: reason.value.trim() })
}
</script>

<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="user" class="status-modal">
      <q-card-section>
        <div class="status-icon" :class="willDeactivate ? 'status-icon-danger' : 'status-icon-positive'">
          <q-icon :name="willDeactivate ? 'person_off' : 'how_to_reg'" size="1.65rem" aria-hidden="true" />
        </div>
        <h2>{{ willDeactivate ? 'Desativar conta' : 'Reativar conta' }}</h2>
        <p v-if="willDeactivate">
          Ao desativar <strong>{{ user.name }}</strong> ({{ user.email }}), todas as sessões ativas serão encerradas imediatamente e o login ficará bloqueado. O histórico de doações, campanhas e movimentações será preservado.
        </p>
        <p v-else>
          Ao reativar <strong>{{ user.name }}</strong> ({{ user.email }}), a pessoa voltará a poder autenticar no sistema com seu papel atual.
        </p>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <q-banner v-if="error" rounded class="bg-red-1 text-negative q-mb-md" role="alert" aria-live="assertive">
          {{ error }}
        </q-banner>
        <q-form id="user-status-form" @submit.prevent="handleSubmit">
          <q-input
            v-model="reason"
            outlined
            label="Motivo para auditoria (opcional)"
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
          :color="willDeactivate ? 'negative' : 'primary'"
          :label="willDeactivate ? 'Sim, desativar conta' : 'Sim, reativar conta'"
          type="submit"
          form="user-status-form"
          :loading="busy"
          :disable="busy"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.status-modal {
  width: min(32rem, 96vw);
  padding: 8px;
  border-radius: 16px;
}

.status-icon {
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  margin-bottom: 14px;
  border-radius: 12px;
}

.status-icon-danger {
  background: #ffdad6;
  color: #ba1a1a;
}

.status-icon-positive {
  background: #d1fae5;
  color: #047857;
}

h2 {
  margin: 0 0 8px;
  font-size: 20px;
  font-weight: 600;
}

p {
  margin: 0;
  color: var(--campaign-muted);
  font-size: 14px;
  line-height: 1.5;
}

.modal-actions .q-btn {
  min-height: 44px;
  padding: 0 18px;
  border-radius: 10px;
}
</style>
