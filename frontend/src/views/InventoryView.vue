<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { CampaignApiError, createAdminItem, listAdminCategories, listPublicCampaignCategories } from '../services/campaign-api'
import { InventoryApiError, deactivateInventoryItem, listAllInventoryItems, listInventory, registerMovement, updateInventoryItem, type InventoryItem } from '../services/inventory-api'
import { inventoryLevel } from './inventory'
import InventoryMovementForm from '../components/inventory/InventoryMovementForm.vue'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const items = ref<InventoryItem[]>([])
const categories = ref<Array<{ id: string; name: string }>>([])
const searchInput = ref<string | null>('')
const search = ref('')
const categoryId = ref('')
const page = ref(1)
const total = ref(0)
const totalPages = ref(0)
const loading = ref(false)
const error = ref('')
const actionError = ref('')
const createItemError = ref('')
const actionBusy = ref(false)
const movementView = computed(() => route.query.acao === 'movimentar')
const campaignId = computed(() => typeof route.query.campanhaId === 'string' ? route.query.campanhaId : '')
const initialMovementItemId = computed(() => typeof route.query.itemId === 'string' ? route.query.itemId : '')
const editOpen = ref(false)
const deleteOpen = ref(false)
const createItemOpen = ref(false)
const movementItems = ref<InventoryItem[]>([])
const movementItemsLoading = ref(false)
const deleteTarget = ref<InventoryItem | null>(null)
const editingId = ref('')
const todayInFortaleza = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const normalizeDecimalInput = (value: string) => value.trim().replace(',', '.')
const movement = ref({ itemId: '', type: 'ENTRADA' as 'ENTRADA' | 'SAIDA', quantity: '', date: todayInFortaleza(), note: '' })
const editor = ref({ name: '', unit: '', categoryId: '', minimumQuantity: '' })
const newItem = ref({ name: '', unit: '', categoryId: '', minimumQuantity: '' })
let requestVersion = 0
let debounce: ReturnType<typeof setTimeout> | undefined
const roleLabel = computed(() => auth.user?.role === 'ADMINISTRADOR' ? 'Administrador' : 'Voluntário')
const statusLabel = { OK: 'OK', BAIXO: 'Baixo', CRITICO: 'Crítico', SEM_MINIMO: 'Mínimo não definido' } as const
const cards = computed(() => items.value.map((item) => ({ ...item, level: inventoryLevel(item.currentQuantity, item.minimumQuantity) })))
const levelBar = { OK: 1, BAIXO: 0.6, CRITICO: 0.25, SEM_MINIMO: 0 } as const
const levelColor = { OK: 'primary', BAIXO: 'orange-10', CRITICO: 'negative', SEM_MINIMO: 'grey-5' } as const

function openMovement(itemId = ''): void {
  const { itemId: _previousItemId, ...query } = route.query
  void router.push({ name: 'inventory', query: { ...query, acao: 'movimentar', ...(itemId ? { itemId } : {}) } })
  actionError.value = ''
  movement.value = { itemId, type: 'ENTRADA', quantity: '', date: todayInFortaleza(), note: '' }
}

async function loadMovementItems(): Promise<void> {
  if (!movementView.value || !auth.token || movementItemsLoading.value) return
  const session = auth.token
  movementItemsLoading.value = true
  try { const result = await listAllInventoryItems(session); if (auth.token === session) movementItems.value = result }
  catch (cause) { await handleActionError(cause, session) }
  finally { if (auth.token === session) movementItemsLoading.value = false }
}

function closeMovement(): void {
  const { acao: _action, itemId: _itemId, ...query } = route.query
  movement.value.itemId = ''
  void router.push({ name: 'inventory', query })
}

function openEdit(item: InventoryItem): void {
  actionError.value = ''
  editingId.value = item.id
  editor.value = { name: item.name, unit: item.unit, categoryId: item.category.id, minimumQuantity: item.minimumQuantity ?? '' }
  editOpen.value = true
}

function openCreateItem(): void {
  createItemError.value = ''
  createItemOpen.value = true
}

async function handleActionError(cause: unknown, session: string | null = auth.token): Promise<void> {
  if (auth.token !== session) return
  if ((cause instanceof InventoryApiError || cause instanceof CampaignApiError) && cause.status === 401) { return }
  if ((cause instanceof InventoryApiError || cause instanceof CampaignApiError) && cause.status === 403) { await router.replace({ name: 'forbidden' }); return }
  actionError.value = cause instanceof Error ? cause.message : 'Não foi possível concluir a operação.'
}

async function saveMovement(): Promise<void> {
  if (!auth.token || actionBusy.value) return
  const session = auth.token
  actionBusy.value = true
  actionError.value = ''
  try {
    const result = await registerMovement(session, movement.value.itemId, movement.value)
    if (auth.token !== session) return
    const updateBalance = (list: InventoryItem[]) => list.map((item) => item.id === result.itemId ? { ...item, currentQuantity: result.currentQuantity } : item)
    items.value = updateBalance(items.value)
    movementItems.value = updateBalance(movementItems.value)
    closeMovement()
    await load()
  } catch (cause) { await handleActionError(cause, session) }
  finally { if (auth.token === session) actionBusy.value = false }
}

async function saveEdit(): Promise<void> {
  if (!auth.token || actionBusy.value) return
  const session = auth.token
  actionBusy.value = true
  actionError.value = ''
  try {
    await updateInventoryItem(session, editingId.value, { ...editor.value, name: editor.value.name.trim(), unit: editor.value.unit.trim(), minimumQuantity: normalizeDecimalInput(editor.value.minimumQuantity) || null })
    if (auth.token !== session) return
    editOpen.value = false
    await load()
  } catch (cause) { await handleActionError(cause, session) }
  finally { if (auth.token === session) actionBusy.value = false }
}

async function removeItem(item: InventoryItem): Promise<void> {
  if (!auth.token || actionBusy.value) return
  deleteTarget.value = item
  actionError.value = ''
  deleteOpen.value = true
}

async function confirmRemoveItem(): Promise<void> {
  const item = deleteTarget.value
  if (!auth.token || actionBusy.value || !item) return
  const session = auth.token
  actionBusy.value = true
  error.value = ''
  try { await deactivateInventoryItem(session, item.id); if (auth.token !== session) return; deleteOpen.value = false; if (items.value.length === 1 && page.value > 1) page.value -= 1; await load() }
  catch (cause) { if (auth.token !== session) return; await handleActionError(cause, session) }
  finally { if (auth.token === session) actionBusy.value = false }
}

async function saveNewItem(): Promise<void> {
  if (!auth.token || actionBusy.value) return
  const session = auth.token
  actionBusy.value = true
  createItemError.value = ''
  try {
    const created = await createAdminItem(session, { ...newItem.value, name: newItem.value.name.trim(), unit: newItem.value.unit.trim(), minimumQuantity: normalizeDecimalInput(newItem.value.minimumQuantity) })
    if (auth.token !== session) return
    movementItems.value = [...movementItems.value.filter((item) => item.id !== created.id), {
      id: created.id, name: created.name, unit: created.unit,
      category: { id: created.categoryId, name: created.categoryName },
      currentQuantity: '0.000', minimumQuantity: created.minimumQuantity ?? null,
    }].sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
    movement.value.itemId = created.id
    await router.replace({ name: 'inventory', query: { ...route.query, acao: 'movimentar', itemId: created.id } })
    createItemOpen.value = false
    newItem.value = { name: '', unit: '', categoryId: '', minimumQuantity: '' }
    await load()
    void listAllInventoryItems(session).then((stock) => { if (auth.token === session) movementItems.value = stock }).catch((cause: unknown) => { void handleActionError(cause, session) })
  } catch (cause) { if (auth.token !== session) return; await handleActionError(cause, session); createItemError.value = actionError.value; actionError.value = '' }
  finally { if (auth.token === session) actionBusy.value = false }
}

async function load(): Promise<void> {
  if (!auth.token) return
  const session = auth.token
  const request = ++requestVersion
  loading.value = true
  error.value = ''
  try {
    const result = await listInventory(session, { search: search.value, categoryId: categoryId.value || undefined, campaignId: campaignId.value || undefined, page: page.value })
    if (request !== requestVersion || auth.token !== session) return
    items.value = result.items
    total.value = result.total
    totalPages.value = result.totalPages
  } catch (cause) {
    if (request !== requestVersion || auth.token !== session) return
    if (cause instanceof InventoryApiError && cause.status === 401) { return }
    if (cause instanceof InventoryApiError && cause.status === 403) { await router.replace({ name: 'forbidden' }); return }
    error.value = cause instanceof Error ? cause.message : 'Não foi possível carregar o inventário.'
  } finally {
    if (request === requestVersion) loading.value = false
  }
}

watch(searchInput, (value) => {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => { search.value = (value ?? '').trim(); page.value = 1; void load() }, 250)
})
watch(categoryId, () => { page.value = 1; void load() })
watch(campaignId, () => { page.value = 1; void load() })
watch(movementView, (active) => { if (active) void loadMovementItems() }, { immediate: true })

let categoryRequestVersion = 0
watch(() => [auth.token, auth.user?.role] as const, ([session, role]) => {
  requestVersion += 1
  const current = ++categoryRequestVersion
  items.value = []
  movementItems.value = []
  categories.value = []
  total.value = 0
  totalPages.value = 0
  page.value = 1
  loading.value = false
  actionBusy.value = false
  movementItemsLoading.value = false
  editOpen.value = false
  deleteOpen.value = false
  createItemOpen.value = false
  actionError.value = ''
  error.value = ''
  if (!session || !role) return
  const categoryRequest = role === 'ADMINISTRADOR' ? listAdminCategories(session) : listPublicCampaignCategories()
  void categoryRequest.then((result) => {
    if (current === categoryRequestVersion && auth.token === session) categories.value = result
  }).catch((cause: unknown) => { void handleActionError(cause, session) })
  void load()
  void loadMovementItems()
}, { immediate: true })
onBeforeUnmount(() => { if (debounce) clearTimeout(debounce); requestVersion += 1 })
</script>

<template>
  <q-page class="inventory-page" :class="{ 'movement-page': movementView }">
    <InventoryMovementForm v-if="movementView" :items="movementItems" :initial-item-id="movement.itemId || initialMovementItemId" :busy="actionBusy" :error="actionError" :categories="categories" :is-admin="auth.user?.role === 'ADMINISTRADOR'" @submit="movement = $event; void saveMovement()" @cancel="closeMovement" @create-item="openCreateItem" />
    <template v-else>
    <header class="inventory-heading">
      <div><p class="inventory-eyebrow">{{ roleLabel }} · Gestão Central</p><h1>Inventário de Estoque</h1><p>Visão geral e controle de suprimentos do Conecta Sertão.</p></div>
    </header>
    <section class="inventory-filters" aria-label="Filtros do inventário">
      <div v-if="campaignId" class="campaign-filter" role="status">Filtrando itens vinculados à campanha <button type="button" @click="(() => { const { campanhaId: _id, ...query } = route.query; void router.replace({ name: 'inventory', query }) })()">Limpar filtro de campanha</button></div>
      <q-input v-model="searchInput" data-cy="inventory-search" outlined clearable clear-value="" aria-label="Buscar por item, categoria ou ID" placeholder="Buscar por item, categoria ou ID..." class="inventory-search"><template #prepend><q-icon name="search" /></template></q-input>
      <div class="category-chips" role="group" aria-label="Filtrar por categoria">
        <button class="category-chip" :class="{ selected: !categoryId }" :aria-pressed="!categoryId" type="button" @click="categoryId = ''">Todos</button>
        <button v-for="category in categories" :key="category.id" class="category-chip" :class="{ selected: categoryId === category.id }" :aria-pressed="categoryId === category.id" type="button" @click="categoryId = category.id">{{ category.name }}</button>
      </div>
    </section>
    <div v-if="actionError && !movementView" class="inventory-message error" role="alert">{{ actionError }}</div>
    <div v-if="error" class="inventory-message error" role="alert">{{ error }} <q-btn flat dense label="Tentar novamente" @click="load" /></div>
    <div v-if="loading && !items.length" class="inventory-message" role="status"><q-spinner color="primary" size="2rem" /> Carregando itens do estoque…</div>
    <div v-else-if="!items.length && !error" class="inventory-message">{{ search || categoryId || campaignId ? 'Nenhum item encontrado para esses filtros.' : 'O inventário ainda não possui itens.' }}</div>
    <div v-else-if="items.length" class="inventory-grid" :aria-busy="loading">
      <article v-for="item in cards" :key="item.id" :data-cy="`inventory-card-${item.name}`" class="stock-card" :class="`level-${item.level.toLowerCase()}`">
        <header class="stock-card-heading"><span class="stock-icon"><q-icon name="inventory_2" /></span><div class="stock-name"><h2>{{ item.name }}</h2><span>{{ item.category.name }}</span></div><q-badge class="level-badge"><span class="badge-dot" aria-hidden="true" />{{ statusLabel[item.level] }}</q-badge></header>
        <div class="stock-quantity"><span>Quantidade Atual</span><strong>{{ Number(item.currentQuantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) }} <small>{{ item.unit }}</small></strong></div>
        <q-linear-progress v-if="item.level !== 'SEM_MINIMO'" rounded size="8px" :value="levelBar[item.level]" :color="levelColor[item.level]" track-color="blue-1" :aria-label="`Nível de estoque: ${statusLabel[item.level]}`" />
        <footer class="stock-meta"><span :class="{ 'minimum-alert': item.level === 'CRITICO' }">Mínimo: {{ item.minimumQuantity === null ? 'não definido' : Number(item.minimumQuantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) }}</span><span v-if="item.targetQuantity">Meta: {{ Number(item.targetQuantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) }} {{ item.unit }}</span><span v-if="auth.user?.role === 'ADMINISTRADOR'" class="card-actions"><button type="button" @click="openEdit(item)">Editar</button><button type="button" @click="removeItem(item)">Excluir</button></span><button type="button" @click="openMovement(item.id)">Movimentar</button></footer>
      </article>
    </div>
    <footer v-if="total" class="inventory-pagination"><span>{{ total }} {{ total === 1 ? 'item' : 'itens' }}</span><q-pagination v-if="totalPages > 1" v-model="page" :max="totalPages" direction-links @update:model-value="load" /></footer>
    </template>
    <q-btn v-if="!movementView" data-cy="inventory-new-movement" class="inventory-fab" icon="add" color="secondary" aria-label="Registrar nova movimentação" @click="openMovement()" />
    <q-dialog v-model="editOpen"><q-card data-cy="inventory-edit-dialog" class="inventory-dialog"><q-card-section><h2>Editar item</h2></q-card-section><q-card-section><q-banner v-if="actionError" class="bg-red-1 text-negative q-mb-md" role="alert">{{ actionError }}</q-banner><q-form class="dialog-form" @submit.prevent="saveEdit"><label>Nome<input v-model="editor.name" required maxlength="150" /></label><label>Unidade<input v-model="editor.unit" required maxlength="40" /></label><label>Categoria<select v-model="editor.categoryId" required><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select></label><label>Quantidade mínima<input v-model="editor.minimumQuantity" inputmode="decimal" placeholder="Opcional" /></label><div class="dialog-actions"><q-btn flat label="Cancelar" v-close-popup :disable="actionBusy" /><q-btn color="primary" type="submit" :loading="actionBusy" label="Salvar item" /></div></q-form></q-card-section></q-card></q-dialog>
    <q-dialog v-model="deleteOpen"><q-card data-cy="inventory-delete-dialog" class="inventory-dialog"><q-card-section><h2>Desativar item</h2><p>Deseja desativar <strong>{{ deleteTarget?.name }}</strong>? A operação pode ser bloqueada se houver saldo ou campanha ativa.</p><q-banner v-if="actionError" class="bg-red-1 text-negative q-mt-md" role="alert">{{ actionError }}</q-banner></q-card-section><q-card-actions align="right"><q-btn flat label="Cancelar" :disable="actionBusy" v-close-popup /><q-btn color="negative" label="Desativar item" :loading="actionBusy" @click="confirmRemoveItem" /></q-card-actions></q-card></q-dialog>
    <q-dialog v-model="createItemOpen"><q-card data-cy="inventory-create-item-dialog" class="inventory-dialog"><q-card-section><h2>Cadastrar item</h2><p>O item ficará disponível no catálogo para esta movimentação.</p></q-card-section><q-card-section><q-banner v-if="createItemError" class="bg-red-1 text-negative q-mb-md" role="alert">{{ createItemError }}</q-banner><q-form class="dialog-form" @submit.prevent="saveNewItem"><label>Nome<input v-model="newItem.name" required maxlength="150" /></label><label>Unidade<input v-model="newItem.unit" required maxlength="40" /></label><label>Categoria<select v-model="newItem.categoryId" required><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select></label><label>Mínimo de estoque<input v-model="newItem.minimumQuantity" inputmode="decimal" /></label><div class="dialog-actions"><q-btn flat label="Cancelar" v-close-popup :disable="actionBusy" /><q-btn color="primary" type="submit" label="Cadastrar item" :loading="actionBusy" /></div></q-form></q-card-section></q-card></q-dialog>
  </q-page>
</template>

<style scoped>
.inventory-page { min-height: calc(100vh - 64px); padding: 42px clamp(20px, 4vw, 64px); background: #f7f8ff; }
.inventory-page.movement-page { padding: 0; }
.inventory-heading h1 { margin: 0; color: #12369a; font-size: clamp(30px, 4vw, 40px); font-weight: 700; }
.inventory-heading p { margin: 8px 0 0; color: #4c5369; font-size: 17px; }
.inventory-heading .inventory-eyebrow { margin: 0 0 6px; color: #64708d; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; }
.inventory-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 24px; margin: 48px 0; }
.campaign-filter { display:flex; flex:0 0 100%; align-items:center; justify-content:space-between; gap:12px; padding:12px 16px; border:1px solid #c8d5f5; border-radius:12px; background:#eaf0ff; color:#12369a; font-size:14px; }
.campaign-filter button { border:0; background:transparent; color:#12369a; font:inherit; font-weight:700; text-decoration:underline; cursor:pointer; }
.inventory-search { flex: 1; min-width: 260px; border-radius: 12px; background: #fff; box-shadow: 0 2px 8px rgb(24 42 90 / 6%); }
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
.level-badge { gap: 6px; padding: 7px 10px; border-radius: 8px; background: #d1fae5; color: #047857; font-weight: 700; }
.badge-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.level-baixo .level-badge { background: #ffead7; color: #9a3412; }
.level-critico .level-badge { background: #c71919; color: white; }
.level-sem_minimo .level-badge { background: #e8eaf0; color: #555b68; }
.level-baixo .stock-quantity strong { color: #9d4300; }
.level-critico .stock-quantity strong { color: #ba1a1a; }
.level-critico .stock-icon { background: #ffdad6; color: #ba1a1a; }
.stock-quantity { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-top: auto; color: #202638; }
.stock-quantity strong { color: #12369a; font-size: 30px; }
.stock-quantity small { color: #30394d; font-size: 16px; font-weight: 400; }
.stock-meta { display: flex; justify-content: space-between; gap: 12px; color: #626a7c; font-size: 13px; font-weight: 600; }
.stock-meta button { border: 0; background: none; color: #12369a; font: inherit; cursor: pointer; }
.card-actions { display: inline-flex; gap: 12px; }
.minimum-alert { color: #b42318; }
.inventory-message { display: flex; min-height: 180px; align-items: center; justify-content: center; gap: 12px; color: #555b68; }
.inventory-message.error { color: #b42318; }
.inventory-pagination { display: flex; justify-content: space-between; align-items: center; margin-top: 28px; color: #555b68; }
.inventory-fab { position: fixed; z-index: 5; right: 32px; bottom: 32px; width: 58px; height: 58px; border-radius: 16px; box-shadow: 0 12px 24px rgb(157 67 0 / 30%); }
.inventory-dialog { width: min(580px, 95vw); }
.inventory-dialog h2 { margin: 0; font-size: 24px; }
.dialog-form { display: grid; gap: 16px; }
.dialog-form label { display: grid; gap: 6px; font-weight: 600; }
.dialog-form input, .dialog-form select, .dialog-form textarea { min-height: 44px; padding: 8px 12px; border: 1px solid #bac1d1; border-radius: 8px; font: inherit; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 800px) { .inventory-filters { align-items: stretch; flex-direction: column; margin: 28px 0; } .category-chips { padding-bottom: 4px; } }
</style>
