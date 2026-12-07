export const passwordPolicyMessage = 'Use 8 a 72 bytes, incluindo maiúscula, minúscula, número e caractere especial.'

export type PasswordRequirement = {
  label: string
  valid: boolean
}

export function getPasswordRequirements(password: string): PasswordRequirement[] {
  const bytes = new TextEncoder().encode(password).length
  return [
    { label: 'De 8 a 72 bytes', valid: bytes >= 8 && bytes <= 72 },
    {
      label: 'Uma letra maiúscula e uma minúscula',
      valid: /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password),
    },
    { label: 'Um número', valid: /\p{N}/u.test(password) },
    { label: 'Um caractere especial', valid: /[\p{P}\p{S}]/u.test(password) },
  ]
}

export function isStrongPassword(password: string): boolean {
  return getPasswordRequirements(password).every((requirement) => requirement.valid)
}
