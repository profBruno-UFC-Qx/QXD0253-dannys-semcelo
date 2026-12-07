export type ScheduleShift = 'MANHA' | 'TARDE'
export type ScheduleStatus = 'PENDENTE' | 'CONFIRMADO' | 'EM_ROTA' | 'COLETADO' | 'CONCLUIDO' | 'CANCELADO' | 'RECUSADO'
export type OperationalScheduleStatus = Exclude<ScheduleStatus, 'PENDENTE'>

export type UpdateScheduleStatusInput = {
  status: OperationalScheduleStatus
  itens?: Array<{ itemId: string; quantidadeRecebida: string }>
  observacoes?: string | null
}

export type ScheduleListQuery = {
  status?: unknown
  campanhaId?: unknown
  busca?: unknown
  page?: unknown
  limit?: unknown
}

export type ScheduleListFilters = {
  donorId?: string
  status?: ScheduleStatus
  campaignId?: string
  search?: string
  page: number
  limit: number
}

export type UpdateDonorScheduleInput = {
  dataColeta?: string
  turno?: ScheduleShift
  usarEnderecoPerfil?: boolean
  endereco?: ScheduleAddress
  itens?: ScheduleItemInput[]
  observacoes?: string | null
  status?: 'CANCELADO'
}

export type ScheduleAddress = {
  rua: string
  numero?: string | null
  complemento?: string | null
  bairro: string
  cidade: string
  uf: string
  cep: string
  pontoReferencia?: string | null
}

export type ScheduleItemInput = {
  itemId: string
  quantidadePrevista: string | number
}

export type CreateScheduleInput = {
  campanhaId: string
  dataColeta?: string
  turno?: ScheduleShift
  usarEnderecoPerfil?: boolean
  endereco?: ScheduleAddress
  itens?: ScheduleItemInput[]
  observacoes?: string | null
}

/** Validated transport data passed to persistence. Address source is checked by the service. */
export type ValidatedCreateScheduleInput = CreateScheduleInput & {
  dataColeta: string
  turno: ScheduleShift
  itens: ScheduleItemInput[]
}
