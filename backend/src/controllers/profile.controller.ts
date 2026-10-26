import type { RequestHandler } from 'express'
import {
  getProfile,
  ProfileNotFoundError,
  ProfileValidationError,
  updateProfile,
} from '../services/profile.service.js'
import { isNotificationCategory } from '../types/profile.js'
import type { Profile, ProfileInput } from '../types/profile.js'

type ProfileOperations = {
  get: typeof getProfile
  update: typeof updateProfile
}

const defaultOperations: ProfileOperations = { get: getProfile, update: updateProfile }

function parseAddress(value: unknown): Profile['address'] | undefined {
  if (value === null) return null
  if (typeof value !== 'object' || Array.isArray(value) || value === null) return undefined
  const address = value as Record<string, unknown>
  const fields = ['rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'cep', 'pontoReferencia']
  if (Object.keys(address).some((field) => !fields.includes(field))) return undefined
  if (
    typeof address.rua !== 'string'
    || typeof address.bairro !== 'string'
    || typeof address.cidade !== 'string'
    || typeof address.uf !== 'string'
    || typeof address.cep !== 'string'
    || ![address.numero, address.complemento, address.pontoReferencia]
      .every((field) => field === undefined || field === null || typeof field === 'string')
  ) return undefined

  return {
    street: address.rua,
    number: address.numero as string | null | undefined ?? null,
    complement: address.complemento as string | null | undefined ?? null,
    district: address.bairro,
    city: address.cidade,
    state: address.uf,
    zipCode: address.cep,
    reference: address.pontoReferencia as string | null | undefined ?? null,
  }
}

function parseProfileInput(value: unknown): ProfileInput | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const body = value as Record<string, unknown>
  const fields = ['telefone', 'notificacoesAtivas', 'preferenciasNotificacao', 'endereco']
  if (
    Object.keys(body).some((field) => !fields.includes(field))
    || !Object.keys(body).length
    || (body.telefone !== null && typeof body.telefone !== 'string')
    || typeof body.notificacoesAtivas !== 'boolean'
    || !Array.isArray(body.preferenciasNotificacao)
    || !body.preferenciasNotificacao.every(isNotificationCategory)
    || !('endereco' in body)
  ) return null

  const address = parseAddress(body.endereco)
  if (address === undefined) return null
  return {
    phone: body.telefone as string | null,
    notificationsActive: body.notificacoesAtivas,
    preferences: body.preferenciasNotificacao,
    address,
  }
}

function toPublicProfile(profile: Profile) {
  return {
    telefone: profile.phone,
    notificacoesAtivas: profile.notificationsActive,
    preferenciasNotificacao: profile.preferences,
    endereco: profile.address
      ? {
          rua: profile.address.street,
          numero: profile.address.number,
          complemento: profile.address.complement,
          bairro: profile.address.district,
          cidade: profile.address.city,
          uf: profile.address.state,
          cep: profile.address.zipCode,
          pontoReferencia: profile.address.reference,
        }
      : null,
  }
}

function sendProfileError(error: unknown, response: Parameters<RequestHandler>[1]) {
  if (error instanceof ProfileValidationError) {
    response.status(400).json({ erro: error.message })
    return
  }
  if (error instanceof ProfileNotFoundError) {
    response.status(404).json({ erro: error.message })
    return
  }
  response.status(500).json({ erro: 'Não foi possível carregar ou salvar seu perfil.' })
}

function handleAsync(
  operation: (request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) => Promise<void>,
): RequestHandler {
  return async (request, response) => {
    try {
      await operation(request, response)
    } catch (error) {
      sendProfileError(error, response)
    }
  }
}

export function createProfileGetHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const profile = await operations.get(request.user.id)
    response.status(200).json({ perfil: toPublicProfile(profile) })
  })
}

export function createProfileUpdateHandler(operations = defaultOperations): RequestHandler {
  return handleAsync(async (request, response) => {
    if (!request.user) {
      response.status(401).json({ erro: 'Autenticação obrigatória.' })
      return
    }
    const input = parseProfileInput(request.body)
    if (!input) {
      response.status(400).json({ erro: 'Informe campos válidos para atualizar o perfil.' })
      return
    }
    const profile = await operations.update(request.user.id, input)
    response.status(200).json({ perfil: toPublicProfile(profile) })
  })
}
