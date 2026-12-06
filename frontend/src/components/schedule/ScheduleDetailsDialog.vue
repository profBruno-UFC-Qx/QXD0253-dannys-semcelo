<script setup lang="ts">
import type { CreatedSchedule } from '../../types/schedule'
import { formatCampaignDate } from '../../utils/campaign-format'
import { formatScheduleShift, formatZipCode } from '../../views/schedule-collection'
import { statusLabels } from '../../views/schedule-presentation'

defineProps<{ details: CreatedSchedule | null }>()
const emit = defineEmits<{ close: [] }>()
</script>
<template>
  <q-dialog :model-value="details !== null"
            @update:model-value="emit('close')"
  >
    <q-card v-if="details"
            class="details-dialog"
            role="dialog"
            aria-labelledby="details-title"
    >
      <q-card-section class="details-header">
        <div class="details-heading">
          <span class="details-heading-icon">
            <q-icon name="calendar_month"
                    size="24px"
            />
          </span><div>
            <span class="details-kicker">
              Agendamento #{{ details.id.slice(0, 8).toUpperCase() }}
            </span><h2 id="details-title">
              Detalhes da coleta
            </h2><p>
              Informações da solicitação de coleta
            </p>
          </div>
        </div>
        <q-btn flat
               round
               dense
               icon="close"
               aria-label="Fechar detalhes"
               v-close-popup
        />
      </q-card-section>
      <q-card-section class="details-body">
        <div class="details-overview">
          <div>
            <span class="details-label">
              Status
            </span><span class="status-tag"
                         :class="details.status.toLowerCase()"
            >
              {{ statusLabels[details.status] }}
            </span>
          </div>
          <div>
            <span class="details-label">
              Data da coleta
            </span><strong>
              {{ details.collectionDate ? formatCampaignDate(details.collectionDate) : 'Data a definir' }}
            </strong><small>
              {{ details.shift ? formatScheduleShift(details.shift) : 'Turno a definir' }}
            </small>
          </div>
          <div>
            <span class="details-label">
              Solicitado em
            </span><strong>
              {{ formatCampaignDate(details.createdAt.slice(0, 10)) }}
            </strong>
          </div>
        </div>
        <div class="details-grid">
          <section class="details-section">
            <h3>
              <q-icon name="person_outline" /> Doador e contato
            </h3><strong>
              {{ details.donor?.name || 'Doador não informado' }}
            </strong><p v-if="details.donor?.phone">
              <q-icon name="phone" /> {{ details.donor.phone }}
            </p><p v-if="details.donor?.email">
              <q-icon name="mail_outline" /> {{ details.donor.email }}
            </p><p v-if="!details.donor?.phone && !details.donor?.email">
              Contato não informado
            </p>
          </section>
          <section class="details-section">
            <h3>
              <q-icon name="volunteer_activism" /> Campanha
            </h3><strong>
              {{ details.campaign?.title ?? 'Doação Geral' }}
            </strong>
          </section>
        </div>
        <section class="details-section">
          <h3>
            <q-icon name="place" /> Endereço de coleta
          </h3><template v-if="details.address">
            <p>
              {{ details.address.street }}<span v-if="details.address.number">
                , {{ details.address.number }}
              </span><span v-if="details.address.complement">
                · {{ details.address.complement }}
              </span>
            </p><p>
              {{ details.address.district }} · {{ details.address.city }}/{{ details.address.state }} · {{ formatZipCode(details.address.zipCode) }}
            </p><p v-if="details.address.reference">
              Referência: {{ details.address.reference }}
            </p>
          </template><p v-else>
            Endereço não informado
          </p>
        </section>
        <section class="details-section">
          <h3>
            <q-icon name="inventory_2" /> Itens da doação
          </h3><div v-if="details.items.length"
                    class="details-items"
          >
            <div v-for="item in details.items"
                 :key="item.itemId"
                 class="details-item"
            >
              <strong>
                {{ item.name }}
              </strong><span>
                Previsto: {{ item.expectedQuantity }} {{ item.unit }}
              </span><span>
                Recebido: {{ item.receivedQuantity }} {{ item.unit }}
              </span>
            </div>
          </div><p v-else>
            Nenhum item informado
          </p>
        </section>
        <section class="details-section">
          <h3>
            <q-icon name="notes" /> Observações
          </h3><p class="details-notes">
            {{ details.notes || 'Nenhuma observação informada.' }}
          </p>
        </section>
      </q-card-section>
      <q-card-actions align="right"
                      class="details-footer"
      >
        <q-btn unelevated
               color="primary"
               no-caps
               label="Fechar"
               v-close-popup
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
<style scoped>
.status-tag {
  display:inline-block;
  padding:5px 10px;
  border-radius:8px;
  background:#e6eeff;
  color:#173bab;
  font-size:12px;
  font-weight:600;
  text-transform:uppercase;
}

.status-tag.pendente {
  background:#ffdbca;
  color:#783200;
}

.status-tag.cancelado,.status-tag.recusado {
  background:#ffdad6;
  color:#93000a;
}

.details-dialog {
  width:700px;
  max-width:95vw;
  border-radius:16px;
  color:#121c2a;
  overflow:hidden;
}

.details-header {
  display:flex;
  justify-content:space-between;
  gap:16px;
  padding:24px 28px;
  border-bottom:1px solid #e6eaf2;
}

.details-heading {
  display:flex;
  align-items:flex-start;
  gap:14px;
}

.details-heading-icon {
  display:grid;
  place-items:center;
  width:48px;
  height:48px;
  flex-shrink:0;
  border-radius:12px;
  background:#e6eeff;
  color:#00288e;
}

.details-kicker,.details-label {
  display:block;
  color:#666b78;
  font-size:11px;
  font-weight:700;
  letter-spacing:.06em;
  text-transform:uppercase;
}

.details-header h2 {
  margin:3px 0 0;
  color:#00288e;
  font-size:22px;
  line-height:28px;
  font-weight:700;
}

.details-header p {
  margin:3px 0 0;
  color:#666b78;
  font-size:13px;
}

.details-body {
  display:grid;
  gap:16px;
  padding:24px 28px;
  background:#f8f9ff;
}

.details-overview {
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:16px;
  padding:18px;
  border-radius:12px;
  background:#eaf0ff;
}

.details-overview strong,.details-overview small {
  display:block;
  margin-top:6px;
}

.details-overview small {
  color:#666b78;
}

.details-overview .status-tag {
  margin-top:6px;
}

.details-grid {
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:16px;
}

.details-section {
  min-width:0;
  padding:18px;
  border:1px solid #e9edf5;
  border-radius:12px;
  background:#fff;
  overflow-wrap:anywhere;
}

.details-section h3 {
  display:flex;
  align-items:center;
  gap:8px;
  margin:0 0 12px;
  color:#00288e;
  font-size:14px;
  line-height:20px;
  font-weight:700;
}

.details-section h3 .q-icon {
  font-size:19px;
}

.details-section p {
  margin:5px 0 0;
  color:#555d6b;
  font-size:14px;
  line-height:21px;
}

.details-items {
  display:grid;
  gap:8px;
}

.details-item {
  display:grid;
  grid-template-columns:minmax(0,1fr) auto auto;
  gap:12px;
  padding:10px 12px;
  border-radius:8px;
  background:#f4f7ff;
  font-size:13px;
}

.details-item span {
  color:#555d6b;
}

.details-notes {
  white-space:pre-wrap;
}

.details-footer {
  padding:16px 28px;
  border-top:1px solid #e6eaf2;
}

.details-footer .q-btn {
  min-width:100px;
  border-radius:8px;
}

@media(max-width:600px) {
  .details-header,.details-body {
    padding:18px;
  }
  .details-grid {
    grid-template-columns:1fr;
  }
  .details-overview {
    grid-template-columns:1fr 1fr;
  }
  .details-item {
    grid-template-columns:1fr 1fr;
  }
  .details-item strong {
    grid-column:1 / -1;
  }
}
</style>
