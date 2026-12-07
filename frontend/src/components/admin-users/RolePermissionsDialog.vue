<script setup lang="ts">
import { rolePermissionsMatrix } from '../../views/admin-users'

defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()
</script>

<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card class="matrix-modal">
      <q-card-section class="matrix-header">
        <div>
          <h2>Matriz de permissões por papel</h2>
          <p>Referência das permissões aplicadas pelo servidor para cada perfil do Conecta Sertão.</p>
        </div>
        <q-btn flat round icon="close" aria-label="Fechar matriz" @click="emit('update:modelValue', false)" />
      </q-card-section>

      <q-separator />

      <q-card-section class="matrix-body">
        <div class="matrix-scroll">
          <table class="matrix-table">
            <caption class="sr-only">Permissões por papel de usuário</caption>
            <thead>
              <tr>
                <th scope="col">Recurso / Operação</th>
                <th scope="col">Doador</th>
                <th scope="col">Voluntário</th>
                <th scope="col">Administrador</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rolePermissionsMatrix" :key="row.resource">
                <td>{{ row.resource }}</td>
                <td><span class="perm-chip" :class="row.donor === 'Sim' ? 'perm-yes' : 'perm-no'">{{ row.donor }}</span></td>
                <td><span class="perm-chip" :class="row.volunteer === 'Sim' ? 'perm-yes' : 'perm-no'">{{ row.volunteer }}</span></td>
                <td><span class="perm-chip" :class="row.admin === 'Sim' ? 'perm-yes' : 'perm-no'">{{ row.admin }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn flat no-caps label="Entendi" @click="emit('update:modelValue', false)" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.matrix-modal {
  width: min(46rem, 96vw);
  border-radius: 16px;
}

.matrix-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.matrix-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.matrix-header p {
  margin: 4px 0 0;
  color: var(--campaign-muted);
  font-size: 14px;
}

.matrix-scroll {
  overflow-x: auto;
}

.matrix-table {
  width: 100%;
  min-width: 520px;
  border-collapse: collapse;
  text-align: left;
}

.matrix-table th {
  padding: 12px;
  background: #eff4ff;
  color: var(--campaign-muted);
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.matrix-table td {
  padding: 14px 12px;
  border-bottom: 1px solid #eff4ff;
  font-size: 14px;
}

.perm-chip {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.perm-yes {
  background: #d1fae5;
  color: #047857;
}

.perm-no {
  background: #e9edf3;
  color: var(--campaign-muted);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
