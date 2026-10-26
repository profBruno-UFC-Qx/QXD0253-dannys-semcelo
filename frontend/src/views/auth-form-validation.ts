import { isStrongPassword, passwordPolicyMessage } from '../utils/password-policy'

export type AuthFormErrors = {
  name?: string
  email?: string
  password?: string
  confirmPassword?: string
}

const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

export function validateAuthForm(
  mode: 'login' | 'register',
  fields: { name: string; email: string; password: string; confirmPassword?: string },
): AuthFormErrors {
  const errors: AuthFormErrors = {}
  const name = fields.name.trim()
  const email = fields.email.trim()

  if (mode === 'register' && (!name || name.length > 255)) {
    errors.name = name ? 'O nome deve ter no máximo 255 caracteres.' : 'Informe seu nome.'
  }

  if (!email || email.length > 255 || !validEmail.test(email)) {
    errors.email = 'Informe um e-mail válido com até 255 caracteres.'
  }

  const passwordBytes = utf8ByteLength(fields.password)
  if (mode === 'register' && !isStrongPassword(fields.password)) {
    errors.password = passwordPolicyMessage
  } else if (mode === 'login' && (passwordBytes === 0 || passwordBytes > 72)) {
    errors.password = 'Informe uma senha válida com até 72 bytes.'
  }

  if (mode === 'register' && fields.confirmPassword !== fields.password) {
    errors.confirmPassword = fields.confirmPassword
      ? 'As senhas não coincidem.'
      : 'Confirme sua senha.'
  }

  return errors
}
