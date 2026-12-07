export class AdminUserValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminUserValidationError'
  }
}

export class AdminUserNotFoundError extends Error {
  constructor() {
    super('Usuário não encontrado.')
    this.name = 'AdminUserNotFoundError'
  }
}

export class AdminUserReauthenticationError extends Error {
  constructor() {
    super('A senha atual do administrador está incorreta.')
    this.name = 'AdminUserReauthenticationError'
  }
}

export class AdminUserConflictError extends Error {
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'AdminUserConflictError'
    this.code = code
  }
}
