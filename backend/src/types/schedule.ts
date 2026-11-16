export type ScheduleShift = 'MANHA' | 'TARDE'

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
