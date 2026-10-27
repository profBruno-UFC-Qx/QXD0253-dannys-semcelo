export class CampaignValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CampaignValidationError'
  }
}

export class CampaignNotFoundError extends Error {
  constructor() {
    super('Campanha não encontrada.')
    this.name = 'CampaignNotFoundError'
  }
}

export class CampaignGoalItemError extends Error {
  constructor() {
    super('Cada meta deve referenciar um item existente e ativo no catálogo.')
    this.name = 'CampaignGoalItemError'
  }
}
