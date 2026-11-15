<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { listPublicCampaignCategories } from '../services/campaign-api'
import { InventoryApiError, listInventory, type InventoryItem } from '../services/inventory-api'
import { inventoryLevel } from './inventory'

const auth = useAuthStore()
const items = ref<InventoryItem[]>([])
const categories = ref<Array<{ id: string; name: string }>>([])
const searchInput = ref('')
const search = ref('')
const categoryId = ref('')
const page = ref(1)
const total = ref(0)
const totalPages = ref(0)
const loading = ref(false)
const error = ref('')
let requestVersion = 0
let debounce: ReturnType<typeof setTimeout> | undefined
const roleLabel = computed(() => auth.user?.role === 'ADMINISTRADOR' ? 'Administrador' : 'Voluntário')
const statusLabel = { OK: 'OK', BAIXO: 'Baixo', CRITICO: 'Crítico', SEM_MINIMO: 'Mínimo não definido' } as const

async function load(): Promise<void> {
  if (!auth.token) return
  const request = ++requestVersion
  loading.value = true
  error.value = ''
  try {
    const result = await listInventory(auth.token, { search: search.value, categoryId: categoryId.value || undefined, page: page.value })
    if (request !== requestVersion) return
    items.value = result.items
    total.value = result.total
    totalPages.value = result.totalPages
  } catch (cause) {
    if (request !== requestVersion) return
    error.value = cause instanceof InventoryApiError && cause.status === 401
      ? 'Sua sessão expirou. Entre novamente.'
      : cause instanceof Error ? cause.message : 'Não foi possível carregar o inventário.'
  } finally {
    if (request === requestVersion) loading.value = false
  }
}

watch(searchInput, (value) => {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => { search.value = value.trim(); page.value = 1; void load() }, 250)
})
watch(categoryId, () => { page.value = 1; void load() })

onMounted(async () => {
  try {
    categories.value = await listPublicCampaignCategories()
  } catch { /* category chips remain usable with the all-items filter */ }
  await load()
})
</script>

<template>
  <q-page class="inventory-page">
    <header class="inventory-heading">
      <div><p class="inventory-eyebrow">{{ roleLabel }} · Gestão Quixadá</p><h1>Inventário de Estoque</h1><p>Visão geral e controle de suprimentos do Conecta Sertão.</p></div>
    </header>
    <section class="inventory-filters" aria-label="Filtros do inventário">
      <q-input v-model="searchInput" outlined clearable aria-label="Buscar item por nome" placeholder="Buscar por nome do item..." class="inventory-search"><template #prepend><q-icon name="search" /></template></q-input>
      <div class="category-chips" role="group" aria-label="Filtrar por categoria">
        <button class="category-chip" :class="{ selected: !categoryId }" type="button" @click="categoryId = ''">Todos</button>
        <button v-for="category in categories" :key="category.id" class="category-chip" :class="{ selected: categoryId === category.id }" type="button" @click="categoryId = category.id">{{ category.name }}</button>
      </div>
    </section>
    <div v-if="error" class="inventory-message error" role="alert">{{ error }} <q-btn flat dense label="Tentar novamente" @click="load" /></div>
    <div v-else-if="loading && !items.length" class="inventory-message" role="status"><q-spinner color="primary" size="2rem" /> Carregando itens do estoque…</div>
    <div v-else-if="!items.length" class="inventory-message">{{ search || categoryId ? 'Nenhum item encontrado para esses filtros.' : 'O inventário ainda não possui itens.' }}</div>
    <div v-else class="inventory-grid" :aria-busy="loading">
      <article v-for="item in items" :key="item.id" class="stock-card" :class="`level-${inventoryLevel(item.currentQuantity, item.minimumQuantity).toLowerCase()}`">
        <header class="stock-card-heading"><span class="stock-icon"><q-icon name="inventory_2" /></span><div class="stock-name"><h2>{{ item.name }}</h2><span>{{ item.category.name }}</span></div><q-badge class="level-badge" :label="statusLabel[inventoryLevel(item.currentQuantity, item.minimumQuantity)]" /></header>
        <div class="stock-quantity"><span>Quantidade Atual</span><strong>{{ Number(item.currentQuantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) }} <small>{{ item.unit }}</small></strong></div>
        <q-linear-progress v-if="item.minimumQuantity && Number(item.minimumQuantity) > 0" rounded size="8px" :value="Math.min(Number(item.currentQuantity) / Number(item.minimumQuantity), 1)" color="primary" track-color="blue-1" aria-label="Saldo comparado ao mínimo" />
        <footer class="stock-meta"><span :class="{ 'minimum-alert': inventoryLevel(item.currentQuantity, item.minimumQuantity) !== 'OK' }">Mínimo: {{ item.minimumQuantity === null ? 'não definido' : Number(item.minimumQuantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) }}</span><span v-if="item.minimumQuantity && Number(item.minimumQuantity) > 0">{{ Math.round(Number(item.currentQuantity) / Number(item.minimumQuantity) * 100) }}% do mínimo</span></footer>
      </article>
    </div>
    <footer v-if="total" class="inventory-pagination"><span>{{ total }} {{ total === 1 ? 'item' : 'itens' }}</span><q-pagination v-if="totalPages > 1" v-model="page" :max="totalPages" direction-links @update:model-value="load" /></footer>
  </q-page>
</template>

<style scoped>
.inventory-page { min-height: calc(100vh - 64px); padding: 42px clamp(20px, 4vw, 64px); background: #f7f8ff; }
.inventory-heading h1 { margin: 0; color: #12369a; font-size: clamp(30px, 4vw, 40px); font-weight: 700; }
.inventory-heading p { margin: 8px 0 0; color: #4c5369; font-size: 17px; }
.inventory-heading .inventory-eyebrow { margin: 0 0 6px; color: #64708d; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; }
.inventory-filters { display: flex; align-items: center; gap: 24px; margin: 48px 0; }
.inventory-search { flex: 1; min-width: 260px; }
.category-chips { display: flex; gap: 10px; overflow-x: auto; }
.category-chip { min-height: 48px; padding: 0 22px; border: 1px solid #c4c9d8; border-radius: 999px; background: #fff; color: #202638; font: inherit; white-space: nowrap; cursor: pointer; }
.category-chip.selected { border-color: #12369a; background: #2347bd; color: white; font-weight: 700; }
.inventory-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 28px; }
.stock-card { display: flex; min-height: 260px; flex-direction: column; gap: 24px; padding: 28px 30px; border: 1px solid #e5e8f2; border-radius: 16px; background: white; box-shadow: 0 5px 15px rgb(24 42 90 / 8%); }
.stock-card.level-critico { border-color: #ffc7c1; }
.stock-card-heading { display: flex; align-items: center; gap: 14px; }
.stock-icon { display: grid; width: 60px; height: 60px; flex: none; place-items: center; border-radius: 12px; background: #e8efff; color: #12369a; font-size: 27px; }
.stock-name { min-width: 0; flex: 1; }
.stock-name h2 { margin: 0; color: #111827; font-size: 21px; line-height: 1.25; }
.stock-name span { color: #606982; font-size: 12px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; }
.level-badge { padding: 7px 10px; border-radius: 8px; background: #d1fae5; color: #047857; font-weight: 700; }
.level-baixo .level-badge { background: #ffead7; color: #9a3412; }
.level-critico .level-badge { background: #c71919; color: white; }
.level-sem_minimo .level-badge { background: #e8eaf0; color: #555b68; }
.stock-quantity { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-top: auto; color: #202638; }
.stock-quantity strong { color: #12369a; font-size: 30px; }
.stock-quantity small { color: #30394d; font-size: 16px; font-weight: 400; }
.stock-meta { display: flex; justify-content: space-between; gap: 12px; color: #626a7c; font-size: 13px; font-weight: 600; }
.minimum-alert { color: #b42318; }
.inventory-message { display: flex; min-height: 180px; align-items: center; justify-content: center; gap: 12px; color: #555b68; }
.inventory-message.error { color: #b42318; }
.inventory-pagination { display: flex; justify-content: space-between; align-items: center; margin-top: 28px; color: #555b68; }
@media (max-width: 800px) { .inventory-filters { align-items: stretch; flex-direction: column; margin: 28px 0; } .category-chips { padding-bottom: 4px; } }
</style>
