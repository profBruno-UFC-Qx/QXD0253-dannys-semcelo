<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import {
  getAccount,
  requestEmailChange,
  updateAccountName,
} from '../api/account'
import type { AccountDetails } from '../api/account'
import {
  getUserProfile,
  profileCategories,
  updateUserProfile,
} from '../api/profile'
import type { ProfileAddress, ProfileCategory, UserProfile } from '../api/profile'

const auth = useAuthStore()
const loading = ref(true)
const loadFailed = ref(false)
const saving = ref(false)
const hasAddress = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const phone = ref('')
const notificationsActive = ref(true)
const preferences = ref<ProfileCategory[]>([])
const address = ref<ProfileAddress>(emptyAddress())
const accountName = ref('')
const accountEmail = ref('')
const pendingEmail = ref<string | null>(null)
const newEmail = ref('')
const emailCurrentPassword = ref('')
const emailDialogOpen = ref(false)
const emailDialogError = ref('')
const accountBusy = ref(false)
const accountError = ref('')
const accountSuccess = ref('')

function emptyAddress(): ProfileAddress {
  return {
    street: '',
    number: null,
    complement: null,
    district: '',
    city: '',
    state: '',
    zipCode: '',
    reference: null,
  }
}

function applyProfile(profile: UserProfile) {
  phone.value = profile.phone ?? ''
  notificationsActive.value = profile.notificationsActive
  preferences.value = [...profile.preferences]
  hasAddress.value = profile.address !== null
  address.value = profile.address ? { ...profile.address } : emptyAddress()
}

function applyAccount(account: AccountDetails) {
  if (auth.user) auth.user.name = account.name
  accountName.value = account.name
  accountEmail.value = account.email
  pendingEmail.value = account.pendingEmail
}

function togglePreference(category: ProfileCategory) {
  preferences.value = preferences.value.includes(category)
    ? preferences.value.filter((selected) => selected !== category)
    : [...preferences.value, category]
}

function addressHasContent(value: ProfileAddress): boolean {
  return Object.values(value).some((field) => typeof field === 'string' && field.trim() !== '')
}

function toPayload(): UserProfile {
  return {
    phone: phone.value.trim() || null,
    notificationsActive: notificationsActive.value,
    preferences: preferences.value,
    address: hasAddress.value && addressHasContent(address.value)
      ? { ...address.value }
      : null,
  }
}

async function loadProfile() {
  loading.value = true
  loadFailed.value = false
  errorMessage.value = ''
  try {
    if (!auth.token) throw new Error('Sua sessão expirou. Entre novamente para continuar.')
    const [profile, account] = await Promise.all([
      getUserProfile(auth.token),
      getAccount(auth.token),
    ])
    applyProfile(profile)
    applyAccount(account)
  } catch (error) {
    loadFailed.value = true
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Não foi possível carregar seu perfil.'
  } finally {
    loading.value = false
  }
}

async function saveAccountName() {
  accountError.value = ''
  accountSuccess.value = ''
  accountBusy.value = true
  try {
    if (!auth.token) throw new Error('Sua sessão expirou. Entre novamente para continuar.')
    applyAccount(await updateAccountName(auth.token, accountName.value))
    accountSuccess.value = 'Nome atualizado com sucesso.'
  } catch (error) {
    accountError.value = error instanceof Error ? error.message : 'Não foi possível atualizar o nome.'
  } finally {
    accountBusy.value = false
  }
}

function openEmailChangeDialog() {
  emailDialogError.value = ''
  newEmail.value = ''
  emailCurrentPassword.value = ''
  emailDialogOpen.value = true
}

function resetEmailChangeDialog() {
  emailDialogError.value = ''
  newEmail.value = ''
  emailCurrentPassword.value = ''
}

async function submitEmailChange() {
  emailDialogError.value = ''
  accountSuccess.value = ''
  accountBusy.value = true
  try {
    if (!auth.token) throw new Error('Sua sessão expirou. Entre novamente para continuar.')
    const result = await requestEmailChange(auth.token, newEmail.value, emailCurrentPassword.value)
    accountEmail.value = result.email
    pendingEmail.value = result.pendingEmail
    accountSuccess.value = `Enviamos um link de confirmação para ${result.pendingEmail}.`
    emailDialogOpen.value = false
  } catch (error) {
    emailDialogError.value = error instanceof Error
      ? error.message
      : 'Não foi possível solicitar a alteração do e-mail.'
  } finally {
    accountBusy.value = false
  }
}

const BRAZILIAN_STATES = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
])

async function saveProfile() {
  errorMessage.value = ''
  successMessage.value = ''
  if (hasAddress.value && !addressHasContent(address.value)) {
    hasAddress.value = false
  }
  const submittedProfile = toPayload()

  if (hasAddress.value && submittedProfile.address) {
    const location = submittedProfile.address
    const normalizedState = location.state.trim().toUpperCase()
    const zipDigits = location.zipCode.replace(/\D/g, '')
    if (!location.street.trim() || !location.district.trim() || !location.city.trim()
      || !normalizedState || !zipDigits) {
      errorMessage.value = 'Preencha rua, bairro, cidade, estado e CEP para salvar o endereço.'
      return
    }
    if (!BRAZILIAN_STATES.has(normalizedState)) {
      errorMessage.value = 'Informe uma UF válida (ex.: CE).'
      return
    }
    if (zipDigits.length !== 8) {
      errorMessage.value = 'Informe um CEP válido com 8 dígitos.'
      return
    }
    location.state = normalizedState
  }

  saving.value = true
  try {
    if (!auth.token) throw new Error('Sua sessão expirou. Entre novamente para continuar.')
    applyProfile(await updateUserProfile(auth.token, submittedProfile))
    successMessage.value = 'Perfil atualizado com sucesso.'
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Não foi possível salvar seu perfil.'
  } finally {
    saving.value = false
  }
}

onMounted(loadProfile)
</script>

<template>
  <q-page class="profile-page q-pa-lg">
    <div class="profile-content">
      <header class="profile-heading">
        <div class="profile-avatar" aria-hidden="true">
          <q-icon name="person_outline" />
        </div>
        <div>
          <p class="eyebrow">SUA CONTA</p>
          <h1>Meu perfil</h1>
          <p class="heading-copy">Gerencie seus dados de contato, localização e interesses.</p>
        </div>
      </header>

      <q-banner v-if="errorMessage" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
        {{ errorMessage }}
        <template #action>
          <q-btn v-if="loadFailed && !loading" flat label="Tentar novamente" @click="loadProfile" />
        </template>
      </q-banner>
      <q-banner v-if="successMessage" rounded class="bg-green-1 text-positive q-mb-md" role="status">
        {{ successMessage }}
      </q-banner>

      <div v-if="loading" class="loading-panel" role="status" aria-live="polite">
        <q-spinner size="2rem" color="primary" />
        <span>Carregando seus dados...</span>
      </div>

      <div v-else-if="!loadFailed" class="profile-sections">
        <q-card flat bordered class="profile-card">
          <q-card-section>
            <div class="section-heading">
              <q-icon name="manage_accounts" aria-hidden="true" />
              <div>
                <h2>Dados básicos da conta</h2>
                <p>Seu nome é atualizado imediatamente. A troca de e-mail exige confirmação no novo endereço.</p>
              </div>
            </div>

            <q-banner v-if="accountError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
              {{ accountError }}
            </q-banner>
            <q-banner v-if="accountSuccess" rounded class="bg-green-1 text-positive q-mb-md" role="status">
              {{ accountSuccess }}
            </q-banner>
            <q-banner v-if="pendingEmail" rounded class="bg-blue-1 text-primary q-mb-md" role="status">
              Aguardando confirmação de <strong>{{ pendingEmail }}</strong>. O e-mail atual continua ativo até a confirmação.
            </q-banner>

            <div class="account-field">
              <q-input
                data-cy="profile-account-name"
                v-model="accountName"
                outlined
                label="Nome completo"
                autocomplete="name"
                maxlength="255"
                :disable="accountBusy"
              />
              <q-btn
                data-cy="profile-save-name"
                class="account-action"
                color="primary"
                label="Salvar nome"
                icon="save"
                :loading="accountBusy"
                :disable="accountBusy"
                @click="saveAccountName"
              />
            </div>

            <q-separator class="q-my-lg" />
            <div class="email-change-fields">
              <q-input :model-value="accountEmail" outlined label="E-mail atual" readonly />
              <q-btn
                data-cy="profile-open-email-dialog"
                class="account-action"
                color="primary"
                label="Alterar e-mail"
                icon="edit"
                :disable="accountBusy"
                @click="openEmailChangeDialog"
              />
            </div>
          </q-card-section>
        </q-card>

        <q-dialog v-model="emailDialogOpen" :persistent="accountBusy" @hide="resetEmailChangeDialog">
          <q-card data-cy="profile-email-dialog" class="email-change-dialog">
            <q-card-section class="row items-center q-pb-none">
              <div>
                <h2>Alterar e-mail</h2>
                <p>Enviaremos um link de confirmação para o novo endereço.</p>
              </div>
              <q-space />
              <q-btn
                v-close-popup
                flat
                round
                dense
                icon="close"
                aria-label="Fechar janela de alteração de e-mail"
                :disable="accountBusy"
              />
            </q-card-section>

            <q-card-section>
              <q-banner v-if="emailDialogError" rounded class="bg-red-1 text-negative q-mb-md" role="alert">
                {{ emailDialogError }}
              </q-banner>
              <q-form class="email-dialog-form" @submit.prevent="submitEmailChange">
                <q-input
                  data-cy="profile-new-email"
                  v-model="newEmail"
                  outlined
                  label="Novo e-mail"
                  type="email"
                  autocomplete="email"
                  maxlength="255"
                  :disable="accountBusy"
                />
                <q-input
                  data-cy="profile-email-password"
                  v-model="emailCurrentPassword"
                  outlined
                  label="Confirme sua senha atual"
                  type="password"
                  autocomplete="current-password"
                  :disable="accountBusy"
                />
                <div class="email-dialog-actions">
                  <q-btn v-close-popup flat no-caps label="Cancelar" :disable="accountBusy" />
                  <q-btn
                    data-cy="profile-email-submit"
                    color="primary"
                    label="Enviar confirmação"
                    icon="mark_email_read"
                    type="submit"
                    :loading="accountBusy"
                    :disable="accountBusy"
                  />
                </div>
              </q-form>
            </q-card-section>
          </q-card>
        </q-dialog>

        <q-form class="profile-form" @submit.prevent="saveProfile">
        <q-card flat bordered class="profile-card">
          <q-card-section>
            <div class="section-heading">
              <q-icon name="contact_phone" aria-hidden="true" />
              <div>
                <h2>Contato</h2>
                <p>Use um telefone com DDD para facilitar o contato sobre suas contribuições.</p>
              </div>
            </div>
            <q-input
              data-cy="profile-phone"
              v-model="phone"
              outlined
              label="Telefone (WhatsApp)"
              placeholder="(88) 90000-0000"
              type="tel"
              autocomplete="tel"
              maxlength="20"
              :disable="saving"
            >
              <template #prepend><q-icon name="call" /></template>
            </q-input>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="profile-card">
          <q-card-section>
            <div class="section-heading">
              <q-icon name="location_on" aria-hidden="true" />
              <div>
                <h2>Endereço</h2>
                <p>Informe onde você está para ajudar a organizar ações próximas.</p>
              </div>
            </div>
            <q-toggle
              data-cy="profile-has-address"
              v-model="hasAddress"
              label="Quero informar meu endereço"
              color="primary"
              :disable="saving"
            />
            <div v-if="hasAddress" class="address-fields">
              <q-input
                v-model="address.street"
                class="address-street"
                outlined
                label="Rua ou logradouro"
                autocomplete="street-address"
                maxlength="255"
                :disable="saving"
              />
              <q-input
                v-model="address.number"
                outlined
                label="Número"
                autocomplete="address-line2"
                maxlength="20"
                :disable="saving"
              />
              <q-input
                v-model="address.complement"
                outlined
                label="Complemento"
                maxlength="255"
                :disable="saving"
              />
              <q-input
                v-model="address.district"
                outlined
                label="Bairro"
                autocomplete="address-level3"
                maxlength="100"
                :disable="saving"
              />
              <q-input
                v-model="address.city"
                outlined
                label="Cidade"
                autocomplete="address-level2"
                maxlength="100"
                :disable="saving"
              />
              <q-input
                data-cy="profile-addr-state"
                v-model="address.state"
                outlined
                label="Estado (UF)"
                autocomplete="address-level1"
                maxlength="2"
                :disable="saving"
              />
              <q-input
                data-cy="profile-addr-zip"
                v-model="address.zipCode"
                outlined
                label="CEP"
                autocomplete="postal-code"
                mask="#####-###"
                :disable="saving"
              />
              <q-input
                v-model="address.reference"
                class="address-reference"
                outlined
                label="Ponto de referência (opcional)"
                maxlength="255"
                :disable="saving"
              />
            </div>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="profile-card">
          <q-card-section>
            <div class="section-heading">
              <q-icon name="notifications_active" aria-hidden="true" />
              <div>
                <h2>Preferências de notificação</h2>
                <p>Escolha os temas sobre os quais quer receber novidades.</p>
              </div>
            </div>
            <q-toggle
              v-model="notificationsActive"
              label="Receber notificações"
              color="primary"
              :disable="saving"
            />
            <div class="category-list" :aria-disabled="!notificationsActive">
              <q-btn
                v-for="category in profileCategories"
                :key="category.value"
                class="category-chip"
                :class="{ 'category-chip-selected': preferences.includes(category.value) }"
                :label="category.label"
                :icon="preferences.includes(category.value) ? 'check' : undefined"
                no-caps
                :disable="saving || !notificationsActive"
                :aria-pressed="preferences.includes(category.value)"
                @click="togglePreference(category.value)"
              />
            </div>
          </q-card-section>
        </q-card>

        <div class="form-actions">
          <q-btn
            class="save-button"
            color="primary"
            label="Salvar alterações"
            icon="save"
            type="submit"
            :loading="saving"
            :disable="saving"
          />
        </div>
        </q-form>

      </div>
    </div>
  </q-page>
</template>

<style scoped>
.profile-page {
  min-height: 100%;
  background: #f8f9ff;
  color: #121c2a;
}

.profile-content {
  width: min(100%, 56rem);
  margin: 0 auto;
}

.profile-heading {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin: 0.5rem 0 1.5rem;
}

.profile-avatar {
  display: grid;
  width: 3.5rem;
  height: 3.5rem;
  flex: 0 0 3.5rem;
  place-items: center;
  border-radius: 50%;
  color: #00288e;
  background: #dde1ff;
  font-size: 1.75rem;
}

.eyebrow {
  margin: 0 0 0.2rem;
  color: #00288e;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.profile-heading h1 {
  margin: 0;
  font-size: 1.75rem;
  font-weight: 700;
  line-height: 1.25;
}

.heading-copy,
.section-heading p {
  margin: 0.25rem 0 0;
  color: #444653;
  line-height: 1.5;
}

.profile-form {
  display: grid;
  gap: 1rem;
}

.profile-sections {
  display: grid;
  gap: 1rem;
}

.profile-card {
  border-color: #d9e3f6;
  border-radius: 1rem;
  background: #fff;
  box-shadow: 0 4px 12px rgba(0, 40, 142, 0.08);
}

.profile-card :deep(.q-card__section) {
  padding: 1.5rem;
}

.section-heading {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  margin-bottom: 1.25rem;
}

.section-heading > :deep(.q-icon) {
  margin-top: 0.1rem;
  color: #00288e;
  font-size: 1.4rem;
}

.section-heading h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.4;
}

.account-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.75rem;
}

.email-change-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.75rem;
}

.email-change-dialog {
  width: min(100%, 32rem);
  border-radius: 1rem;
}

.email-change-dialog h2 {
  margin: 0;
  font-size: 1.25rem;
}

.email-change-dialog p {
  margin: 0.25rem 0 0;
  color: #444653;
  line-height: 1.5;
}

.email-dialog-form {
  display: grid;
  gap: 0.75rem;
}

.email-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.account-action {
  min-height: 3rem;
  border-radius: 0.5rem;
}

.address-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 1rem;
}

.address-street,
.address-reference {
  grid-column: 1 / -1;
}

.category-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.category-chip {
  min-height: 2.75rem;
  border: 1px solid #c4c5d5;
  border-radius: 999px;
  color: #444653;
  background: #f8f9ff;
}

.category-chip-selected {
  border-color: #00288e;
  color: #fff;
  background: #1e40af;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  padding-bottom: 1rem;
}

.save-button {
  min-height: 3rem;
  border-radius: 0.5rem;
}

.loading-panel {
  display: flex;
  min-height: 16rem;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  color: #444653;
}

@media (max-width: 599px) {
  .profile-page {
    padding: 1rem !important;
  }

  .profile-heading {
    align-items: flex-start;
    gap: 0.75rem;
  }

  .profile-avatar {
    width: 3rem;
    height: 3rem;
    flex-basis: 3rem;
  }

  .profile-heading h1 {
    font-size: 1.5rem;
  }

  .profile-card :deep(.q-card__section) {
    padding: 1rem;
  }

  .address-fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .address-street,
  .address-reference {
    grid-column: auto;
  }

  .account-field,
  .email-change-fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .email-dialog-actions > .q-btn {
    flex: 1 1 auto;
  }

  .form-actions,
  .save-button,
  .account-action {
    width: 100%;
  }
}
</style>
