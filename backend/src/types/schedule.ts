export type ScheduleShift = 'MANHA' | 'TARDE'
export type ScheduleStatus = 'PENDENTE' | 'CONFIRMADO' | 'EM_ROTA' | 'COLETADO' | 'CONCLUIDO' | 'CANCELADO' | 'RECUSADO'
export type OperationalScheduleStatus = Exclude<ScheduleStatus, 'PENDENTE'>

export type UpdateScheduleStatusInput = {
  status: OperationalScheduleStatus
  observacoes?: string | null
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
