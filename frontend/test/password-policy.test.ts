import { describe, expect, it } from 'vitest'
import { getPasswordRequirements, isStrongPassword } from '../src/utils/password-policy'

describe('password policy', () => {
  it('reports every requirement and marks each one as the password is entered', () => {
    expect(getPasswordRequirements('senha1')).toEqual([
      { label: 'De 8 a 72 bytes', valid: false },
      { label: 'Uma letra maiúscula e uma minúscula', valid: false },
      { label: 'Um número', valid: true },
      { label: 'Um caractere especial', valid: false },
    ])
  })

  it('accepts strong passwords within the UTF-8 byte limit and rejects weak or overlong values', () => {
    expect(isStrongPassword('Senha-forte-123!')).toBe(true)
    expect(isStrongPassword('senha-forte-123!')).toBe(false)
    expect(isStrongPassword(`${'é'.repeat(35)}A1!`)).toBe(false)
  })
})
