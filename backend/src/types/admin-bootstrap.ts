export type BootstrapAdministrator = {
  name: string
  email: string
  passwordHash: string
}

export type BootstrapResult =
  | { kind: 'created'; id: string; email: string }
  | { kind: 'administrator-exists' }
  | { kind: 'email-in-use' }
