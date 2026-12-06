export const userRoles = ['ADMINISTRADOR', 'VOLUNTARIO', 'DOADOR'] as const

export type UserRole = (typeof userRoles)[number]

export type AuthUser = {
  id: string
  name?: string
  role: UserRole
}

export type RegisteredUser = AuthUser & {
  name: string
  email: string
  createdAt: string
}

export function isUserRole(role: unknown): role is UserRole {
  return typeof role === 'string' && userRoles.some((userRole) => userRole === role)
}
