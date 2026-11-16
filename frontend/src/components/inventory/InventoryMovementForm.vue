<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InventoryItem } from '../../services/inventory-api'
import { filterMovementItems, inventoryLevel, isHighImpactEntry, validateMovement, type MovementType } from '../../views/inventory'

const props = defineProps<{ items: InventoryItem[]; initialItemId?: string; busy: boolean; error: string; isAdmin: boolean; categories: Array<{ id: string; name: string }> }>()
const emit = defineEmits<{ submit: [value: { itemId: string; type: MovementType; quantity: string; date: string; note: string }]; cancel: []; createItem: [] }>()
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
const type = ref<MovementType>('ENTRADA')
const itemId = ref('')
const search = ref('')
const categoryId = ref('')
const quantity = ref('')
const date = ref(today())
const note = ref('')
const opened = ref(false)
const activeIndex = ref(-1)
const localError = ref('')
const selectedItem = computed(() => props.items.find((item) => item.id === itemId.value))
const suggestions = computed(() => filterMovementItems(props.items, search.value, categoryId.value).slice(0, 30))
const highImpact = computed(() => isHighImpactEntry(type.value, selectedItem.value))
const insufficient = computed(() => {
  if (type.value !== 'SAIDA' || !selectedItem.value || !quantity.value.trim()) return false
  const parsed = Number(quantity.value.trim().replace(',', '.'))
  return Number.isFinite(parsed) && parsed > 0 && parsed > Number(selectedItem.value.currentQuantity)
})
const selectedLevel = computed(() => selectedItem.value ? inventoryLevel(selectedItem.value.currentQuantity, selectedItem.value.minimumQuantity) : null)

watch(() => props.initialItemId, (id) => {
  if (!id) { clearSelectedItem(); return }
  selectItem(props.items.find((item) => item.id === id))
}, { immediate: true })
watch(() => props.items, (items) => {
  if (props.initialItemId) selectItem(items.find((item) => item.id === props.initialItemId))
})
function clearSelectedItem(): void {
  itemId.value = ''; search.value = ''; categoryId.value = ''; opened.value = false
}
function selectItem(item?: InventoryItem): void {
  if (!item) return
  itemId.value = item.id; search.value = item.name; categoryId.value = item.category.id; opened.value = false; activeIndex.value = -1; localError.value = ''
}
function onSearch(value: string): void {
  search.value = value; itemId.value = ''; opened.value = true; activeIndex.value = -1
}
function onCategoryChange(): void {
  if (selectedItem.value && selectedItem.value.category.id !== categoryId.value) { itemId.value = ''; search.value = '' }
  opened.value = true
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') { event.preventDefault(); opened.value = true; activeIndex.value = Math.min(activeIndex.value + 1, suggestions.value.length - 1) }
  if (event.key === 'ArrowUp') { event.preventDefault(); activeIndex.value = Math.max(0, activeIndex.value - 1) }
  if (event.key === 'Enter' && opened.value && activeIndex.value >= 0) { event.preventDefault(); selectItem(suggestions.value[activeIndex.value]) }
  if (event.key === 'Escape') opened.value = false
}
function submit(): void {
  const result = validateMovement({ itemId: itemId.value, type: type.value, quantity: quantity.value, date: date.value, note: note.value }, selectedItem.value?.currentQuantity)
  localError.value = result.error
  if (result.error || insufficient.value) return
  emit('submit', { itemId: itemId.value, type: type.value, quantity: result.quantity, date: date.value, note: note.value.trim() })
}
</script>

<template>
  <section class="movement-view" aria-labelledby="movement-title">
    <header class="movement-header">
      <button class="back-button" type="button" aria-label="Voltar ao Inventário" @click="emit('cancel')"><q-icon name="arrow_back" /></button>
      <div><nav aria-label="Navegação estrutural"><span>Estoque</span><q-icon name="chevron_right" /><span>Inventário</span></nav><h1 id="movement-title">Nova Movimentação</h1><p>Registre entradas de doações ou saídas para famílias assistidas.</p></div>
    </header>
    <main class="movement-content">
      <div class="type-toggle" role="group" aria-label="Tipo de movimentação">
        <button type="button" :aria-pressed="type === 'ENTRADA'" :class="{ active: type === 'ENTRADA' }" @click="type = 'ENTRADA'"><q-icon name="arrow_downward" />Entrada</button>
        <button type="button" :aria-pressed="type === 'SAIDA'" :class="{ active: type === 'SAIDA' }" @click="type = 'SAIDA'"><q-icon name="arrow_upward" />Saída</button>
      </div>
      <div v-if="highImpact && selectedItem" class="impact-banner"><q-icon name="volunteer_activism" /><div><strong>Ação de Alto Impacto!</strong><p>Você está registrando a entrada de “{{ selectedItem.name }}”, item com nível de estoque {{ selectedLevel === 'CRITICO' ? 'crítico' : 'baixo' }}.</p></div></div>
      <div v-if="insufficient && selectedItem" class="stock-warning" role="alert"><q-icon name="warning" /><span>Atenção: a quantidade solicitada excede o estoque atual ({{ Number(selectedItem.currentQuantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) }} {{ selectedItem.unit }} disponíveis).</span></div>
      <q-banner v-if="localError || error" class="error-banner" role="alert">{{ localError || error }}</q-banner>
      <form class="movement-card" @submit.prevent="submit">
        <div class="item-grid">
          <div class="field autocomplete"><label for="item-search">Item <span>*</span></label><div class="search-wrap"><q-icon name="search" /><input id="item-search" :value="search" role="combobox" aria-autocomplete="list" :aria-expanded="opened" aria-controls="movement-options" :aria-activedescendant="activeIndex >= 0 ? `movement-option-${activeIndex}` : undefined" placeholder="Busque por nome, categoria ou ID..." autocomplete="off" @focus="opened = true" @blur="opened = false" @input="onSearch(($event.target as HTMLInputElement).value)" @keydown="onKeydown" /></div>
            <ul v-if="opened && suggestions.length" id="movement-options" class="suggestions" role="listbox"><li v-for="(item, index) in suggestions" :id="`movement-option-${index}`" :key="item.id" role="option" :aria-selected="item.id === itemId" :class="{ highlighted: activeIndex === index }" @mousedown.prevent="selectItem(item)"><span><strong>{{ item.name }}</strong><small>Estoque atual: {{ Number(item.currentQuantity).toLocaleString('pt-BR') }} {{ item.unit }} <em v-if="inventoryLevel(item.currentQuantity, item.minimumQuantity) === 'BAIXO'">(Baixo)</em><em v-else-if="inventoryLevel(item.currentQuantity, item.minimumQuantity) === 'CRITICO'" class="critical">(Crítico)</em></small></span><q-icon name="arrow_outward" /></li></ul>
            <p v-else-if="opened && search && !suggestions.length" class="no-suggestions">Nenhum item encontrado.</p>
            <button v-if="isAdmin" class="create-link" type="button" @click="emit('createItem')"><q-icon name="add_circle" /> Item não encontrado? Cadastrar novo</button>
          </div>
          <div class="field"><label for="movement-category">Categoria</label><select id="movement-category" v-model="categoryId" @change="onCategoryChange"><option value="">Todas as categorias</option><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select></div>
        </div>
        <hr>
        <div class="details-grid">
          <div class="field"><label for="movement-quantity">Quantidade <span>*</span></label><input id="movement-quantity" v-model="quantity" inputmode="decimal" placeholder="Ex: 10" :aria-invalid="insufficient" :class="{ invalid: insufficient }" /></div>
          <div class="field"><label for="movement-unit">Unidade de Medida</label><input id="movement-unit" :value="selectedItem?.unit ?? '—'" readonly /></div>
          <div class="field"><label for="movement-date">Data da Movimentação <span>*</span></label><input id="movement-date" v-model="date" type="date" required /></div>
        </div>
        <div class="field"><label for="movement-note">Observações (Opcional)</label><textarea id="movement-note" v-model="note" rows="3" maxlength="1000" :placeholder="type === 'SAIDA' ? 'Informe a destinação, família assistida ou informações logísticas.' : 'Adicione detalhes sobre condição, lote ou informações logísticas.'" /></div>
        <footer><button class="cancel" type="button" :disabled="busy" @click="emit('cancel')">Cancelar</button><button class="submit" type="submit" :disabled="busy || insufficient"><q-spinner v-if="busy" /> <q-icon v-else name="check_circle" />{{ type === 'ENTRADA' ? 'Registrar Entrada' : 'Registrar Saída' }}</button></footer>
      </form>
    </main>
  </section>
</template>

<style scoped>
.movement-view{min-height:calc(100vh - 64px);background:#f7f8ff;color:#121c2a}.movement-header{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:20px;padding:20px clamp(20px,4vw,64px);background:#f7f8ffee;border-bottom:1px solid #dee3f2;backdrop-filter:blur(12px)}.movement-header h1{margin:3px 0;color:#121c2a;font-size:clamp(26px,3vw,36px)}.movement-header p{margin:0;color:#596275}.movement-header nav{display:flex;align-items:center;gap:4px;color:#626a7c;font-size:13px}.back-button{width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:#343b4c;font-size:22px;cursor:pointer}.back-button:hover{background:#e9edfa}.movement-content{width:min(1040px,100%);margin:auto;padding:36px 24px 56px}.type-toggle{display:flex;width:min(410px,100%);margin:0 auto 28px;padding:4px;border-radius:99px;background:#dee9fc}.type-toggle button{display:flex;flex:1;align-items:center;justify-content:center;gap:8px;min-height:52px;border:0;border-radius:99px;background:transparent;color:#343b4c;font:inherit;cursor:pointer}.type-toggle button.active{background:white;color:#00288e;font-weight:700;box-shadow:0 1px 3px #0002}.impact-banner,.stock-warning,.error-banner{display:flex;gap:14px;align-items:center;margin:0 0 16px;padding:16px;border:1px solid;border-radius:14px}.impact-banner{background:#00489e;color:white;border-color:#adc6ff}.impact-banner p{margin:4px 0 0;color:#e5edff}.impact-banner>.q-icon,.stock-warning>.q-icon{font-size:24px}.stock-warning,.error-banner{background:#ffdad6;color:#93000a;border-color:#ba1a1a33}.movement-card{display:grid;gap:28px;padding:clamp(22px,4vw,40px);border:1px solid #c4c5d54d;border-radius:24px;background:white;box-shadow:0 5px 15px #182a5a14}.item-grid,.details-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:24px}.item-grid>.field:first-child{grid-column:span 8}.item-grid>.field:last-child{grid-column:span 4}.details-grid>.field{grid-column:span 4}.field{position:relative;display:grid;align-content:start;gap:8px}.field label{font-weight:600}.field label span{color:#ba1a1a}.field input,.field select,.field textarea,.search-wrap{width:100%;min-height:54px;padding:12px 16px;border:1px solid #b8bfd1;border-radius:14px;background:#f9faff;color:#121c2a;font:inherit}.field textarea{resize:vertical}.field input:focus,.field select:focus,.field textarea:focus,.search-wrap:focus-within{outline:2px solid #00288e;outline-offset:1px}.field input[readonly]{color:#596275}.search-wrap{display:flex;align-items:center;gap:12px}.search-wrap>.q-icon{color:#687186}.search-wrap input{min-height:0;padding:0;border:0;background:transparent;outline:none!important}.suggestions{position:absolute;top:82px;left:0;z-index:4;width:100%;max-height:240px;overflow:auto;margin:0;padding:4px 0;border:1px solid #c4c9d8;border-radius:12px;background:white;box-shadow:0 8px 22px #182a5a22;list-style:none}.suggestions li{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;cursor:pointer}.suggestions li:hover,.suggestions li.highlighted{background:#eef2ff}.suggestions small{display:block;margin-top:4px;color:#626a7c}.suggestions em{color:#9d4300;font-style:normal}.suggestions em.critical{color:#ba1a1a}.no-suggestions{color:#626a7c}.create-link{justify-self:end;border:0;background:transparent;color:#00288e;text-decoration:underline;font:inherit;cursor:pointer}.create-link :deep(.q-icon){vertical-align:middle}hr{width:100%;border:0;border-top:1px solid #c4c5d580}.field input.invalid{border-color:#ba1a1a}.movement-card footer{display:flex;justify-content:flex-end;gap:16px;padding-top:24px;border-top:1px solid #c4c5d580}.movement-card footer button{display:flex;align-items:center;justify-content:center;gap:8px;min-width:150px;min-height:48px;padding:0 24px;border-radius:99px;font:inherit;font-weight:700;cursor:pointer}.cancel{border:1px solid #00288e;background:transparent;color:#00288e}.submit{border:0;background:#9d4300;color:white;box-shadow:0 3px 10px #9d430033}.submit:disabled,.cancel:disabled{opacity:.6;cursor:not-allowed}@media(max-width:700px){.item-grid>.field:first-child,.item-grid>.field:last-child,.details-grid>.field{grid-column:1/-1}.movement-card footer{flex-direction:column-reverse}.movement-card footer button{width:100%}.movement-content{padding-inline:16px}}
.movement-header{top:64px}
</style>
