<script setup lang="ts">
import { computed } from 'vue'
import { computePaginationWindow } from '../utils/pagination'

const props = withDefaults(defineProps<{
  page: number
  totalPages: number
  ariaLabel?: string
  maxVisible?: number
}>(), {
  ariaLabel: 'Paginação',
  maxVisible: 5,
})

const emit = defineEmits<{
  'update:page': [page: number]
}>()

const pageNumbers = computed(() =>
  computePaginationWindow(props.page, props.totalPages, props.maxVisible),
)

function goTo(target: number) {
  if (target < 1 || target > props.totalPages || target === props.page) return
  emit('update:page', target)
}
</script>

<template>
  <nav
    v-if="totalPages > 1"
    class="app-pagination row justify-center items-center q-gutter-xs q-mt-lg"
    :aria-label="ariaLabel"
  >
    <q-btn
      flat
      round
      icon="chevron_left"
      aria-label="Página anterior"
      :disable="page <= 1"
      @click="goTo(page - 1)"
    />
    <q-btn
      v-for="number in pageNumbers"
      :key="number"
      :outline="number !== page"
      :color="number === page ? 'primary' : 'grey-8'"
      :label="String(number)"
      :aria-label="`Página ${number}`"
      :aria-current="number === page ? 'page' : undefined"
      @click="goTo(number)"
    />
    <q-btn
      flat
      round
      icon="chevron_right"
      aria-label="Próxima página"
      :disable="page >= totalPages"
      @click="goTo(page + 1)"
    />
  </nav>
</template>

<style scoped>
.app-pagination :deep(.q-btn) {
  min-width: 40px;
  min-height: 40px;
  border-radius: 8px;
}
</style>
