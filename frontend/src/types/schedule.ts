import type { ProfileAddress } from '../api/profile'

export type ScheduleShift = 'MANHA' | 'TARDE'
export type ScheduleAddress = ProfileAddress
export type ScheduleItemInput = { itemId: string; quantidadePrevista: string }
export type CreateSchedulePayload = {
  campanhaId: string
  dataColeta: string
  turno: ScheduleShift
  usarEnderecoPerfil: boolean
  endereco?: {
    rua: string; numero: string | null; complemento: string | null; bairro: string
    cidade: string; uf: string; cep: string; pontoReferencia: string | null
  }
  itens: ScheduleItemInput[]
  observacoes: string | null
}
export type CreatedSchedule = {
  id: string; donationId: string; campaignId: string; donorId: string; status: string
  collectionDate: string; shift: ScheduleShift; notes: string | null; address: ScheduleAddress
  items: Array<{ itemId: string; name: string; unit: string; expectedQuantity: string; receivedQuantity: string }>
  createdAt: string
}
export class ScheduleApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ScheduleApiError'
    this.status = status
    this.code = code
  }
}
