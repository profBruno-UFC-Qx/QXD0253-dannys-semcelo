<script setup lang="ts">
import type { ScheduleStatus, OperationalScheduleStatus } from '../../types/schedule'
import { getAllowedNextStatuses } from '../../views/schedule-management'
import { actionLabels, actionIcons } from '../../views/schedule-presentation'

defineProps<{ status: ScheduleStatus; busy: boolean }>()
const emit = defineEmits<{ change: [status: OperationalScheduleStatus] }>()
</script>

<template>
  <q-btn
    v-for="next in getAllowedNextStatuses(status)"
    :key="next"
    flat
    round
    dense
    :color="next === 'CANCELADO' || next === 'RECUSADO' ? 'negative' : 'primary'"
    :icon="actionIcons[next]"
    :aria-label="actionLabels[next]"
    :disable="busy"
    @click="emit('change', next)"
  >
    <q-tooltip>
      {{ actionLabels[next] }}
    </q-tooltip>
  </q-btn>
</template>
