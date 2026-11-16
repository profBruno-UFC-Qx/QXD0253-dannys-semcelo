export class ScheduleValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScheduleValidationError'
  }
}

export class ScheduleCampaignNotFoundError extends Error {
  constructor() {
    super('Campanha não encontrada.')
    this.name = 'ScheduleCampaignNotFoundError'
  }
}

export class ScheduleConflictError extends Error {
  readonly code = 'CAMPANHA_INDISPONIVEL'

  constructor() {
    super('A campanha não está ativa para receber agendamentos.')
    this.name = 'ScheduleConflictError'
  }
}

export class ScheduleUnacceptedItemError extends Error {
  constructor() {
    super('Um ou mais itens informados não estão na lista de doações aceitas ou ativas.')
    this.name = 'ScheduleUnacceptedItemError'
  }
}
