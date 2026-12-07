import {
  findProfileByUserId,
  updateProfileByUserId,
} from '../repositories/profile.repository.js'
import { isNotificationCategory } from '../types/profile.js'
import type { Profile, ProfileInput } from '../types/profile.js'

export class ProfileValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProfileValidationError'
  }
}

export class ProfileNotFoundError extends Error {
  constructor() {
    super('Perfil não encontrado.')
    this.name = 'ProfileNotFoundError'
  }
}

export type ProfileRepository = {
  findByUserId: (userId: string) => Promise<Profile | null>
  update: (userId: string, input: ProfileInput) => Promise<Profile | null>
}

const defaultRepository: ProfileRepository = {
  findByUserId: findProfileByUserId,
  update: updateProfileByUserId,
}

function normalizePhone(value: string | null): string | null {
  if (value === null || value.trim() === '') return null
  const phone = value.trim()
  const digits = phone.replace(/\D/g, '')
  if (!/^\+?[\d\s()-]+$/.test(phone) || phone.length > 20 || digits.length < 10 || digits.length > 13) {
    throw new ProfileValidationError('Informe um telefone válido com DDD.')
  }
  return phone
}

const BRAZILIAN_STATES = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
])

function normalizeAddress(address: Profile['address']): Profile['address'] {
  if (address === null) return null

  const normalized = {
    street: address.street.trim(),
    number: address.number?.trim() || null,
    complement: address.complement?.trim() || null,
    district: address.district.trim(),
    city: address.city.trim(),
    state: address.state.trim().toUpperCase(),
    zipCode: address.zipCode.replace(/\D/g, ''),
    reference: address.reference?.trim() || null,
  }

  if (
    !normalized.street || normalized.street.length > 255
    || (normalized.number && normalized.number.length > 20)
    || (normalized.complement && normalized.complement.length > 255)
    || !normalized.district || normalized.district.length > 100
    || !normalized.city || normalized.city.length > 100
    || !BRAZILIAN_STATES.has(normalized.state)
    || !/^\d{8}$/.test(normalized.zipCode)
    || (normalized.reference && normalized.reference.length > 255)
  ) {
    throw new ProfileValidationError('Revise os campos obrigatórios do endereço.')
  }

  return normalized
}

function normalizeProfile(input: ProfileInput): ProfileInput {
  if (typeof input.notificationsActive !== 'boolean') {
    throw new ProfileValidationError('Informe se deseja receber notificações.')
  }
  if (!Array.isArray(input.preferences) || input.preferences.some((value) => !isNotificationCategory(value))) {
    throw new ProfileValidationError('Selecione categorias válidas para as notificações.')
  }

  return {
    phone: normalizePhone(input.phone),
    notificationsActive: input.notificationsActive,
    preferences: [...new Set(input.preferences)],
    address: normalizeAddress(input.address),
  }
}

export async function getProfile(
  userId: string,
  repository: ProfileRepository = defaultRepository,
): Promise<Profile> {
  const profile = await repository.findByUserId(userId)
  if (!profile) throw new ProfileNotFoundError()
  return profile
}

export async function updateProfile(
  userId: string,
  input: ProfileInput,
  repository: ProfileRepository = defaultRepository,
): Promise<Profile> {
  const profile = await repository.update(userId, normalizeProfile(input))
  if (!profile) throw new ProfileNotFoundError()
  return profile
}
