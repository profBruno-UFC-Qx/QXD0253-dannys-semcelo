import { describe, expect, it } from 'vitest'
import { validateAuthForm } from '../src/views/auth-form-validation'

const validRegistration = {
  name: 'Ana Silva',
  email: 'ana@example.com',
  password: 'Senha-forte-123!',
  confirmPassword: 'Senha-forte-123!',
}

const passwordError = 'Use 8 a 72 bytes, incluindo maiúscula, minúscula, número e caractere especial.'

describe('authentication form validation', () => {
  it('requires a non-empty name, valid email and a password within backend limits on registration', () => {
    expect(validateAuthForm('register', {
      name: ' ',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'short',
    })).toEqual({
      name: 'Informe seu nome.',
      email: 'Informe um e-mail válido com até 255 caracteres.',
      password: passwordError,
    })
  })

  it('accepts valid registration and measures the password in UTF-8 bytes', () => {
    expect(validateAuthForm('register', {
      ...validRegistration,
      password: `${'é'.repeat(34)}A1!`,
      confirmPassword: `${'é'.repeat(34)}A1!`,
    })).toEqual({})
    expect(validateAuthForm('register', {
      ...validRegistration,
      password: `${'é'.repeat(35)}A1!`,
      confirmPassword: `${'é'.repeat(35)}A1!`,
    }).password).toBe(passwordError)
  })

  it('requires confirmation to match the strong password', () => {
    expect(validateAuthForm('register', {
      ...validRegistration,
      confirmPassword: 'Senha-diferente-123!',
    }).confirmPassword).toBe('As senhas não coincidem.')
  })

  it('requires every password strength criterion', () => {
    const weakPasswords = ['senha-forte-123!', 'SENHA-FORTE-123!', 'Senha-forte-abc!', 'SenhaForte123']
    for (const password of weakPasswords) {
      expect(validateAuthForm('register', {
        ...validRegistration,
        password,
        confirmPassword: password,
      }).password).toBe(passwordError)
    }
  })

  it('rejects names and email addresses longer than the API accepts', () => {
    expect(validateAuthForm('register', {
      ...validRegistration,
      name: 'a'.repeat(256),
    }).name).toBe('O nome deve ter no máximo 255 caracteres.')
    expect(validateAuthForm('login', {
      ...validRegistration,
      email: `${'a'.repeat(247)}@test.com`,
    }).email).toBe('Informe um e-mail válido com até 255 caracteres.')
  })

  it('allows short passwords on login but requires a non-empty password of at most 72 bytes', () => {
    expect(validateAuthForm('login', {
      ...validRegistration,
      password: 'x',
    })).toEqual({})
    expect(validateAuthForm('login', {
      ...validRegistration,
      password: '',
    }).password).toBe('Informe uma senha válida com até 72 bytes.')
    expect(validateAuthForm('login', {
      ...validRegistration,
      password: 'é'.repeat(37),
    }).password).toBe('Informe uma senha válida com até 72 bytes.')
  })
})
