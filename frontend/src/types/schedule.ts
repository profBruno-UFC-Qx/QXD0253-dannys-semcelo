import type { ProfileAddress } from '../api/profile'

export type ScheduleStatus = 'PENDENTE' | 'CONFIRMADO' | 'EM_ROTA' | 'COLETADO' | 'CONCLUIDO' | 'CANCELADO' | 'RECUSADO'
export type OperationalScheduleStatus = Exclude<ScheduleStatus, 'PENDENTE'>
export type ScheduleDonor = { id: string; name: string; email: string; phone: string | null }
export type SchedulePage = { schedules: CreatedSchedule[]; page: number; limit: number; total: number; totalPages: number }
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
  id: string; donationId: string; campaignId: string | null; donorId: string; status: ScheduleStatus
  collectionDate: string | null; shift: ScheduleShift | null; notes: string | null; address: ScheduleAddress | null
  donor?: ScheduleDonor | null
  campaign: { id: string; title: string } | null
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
