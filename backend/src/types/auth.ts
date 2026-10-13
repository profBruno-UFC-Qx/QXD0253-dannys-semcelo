export const userRoles = ['ADMINISTRADOR', 'VOLUNTARIO', 'DOADOR'] as const

export type UserRole = (typeof userRoles)[number]

export type AuthenticatedUser = {
  id: string
  role: UserRole
}

export function isUserRole(role: string): role is UserRole {
  return userRoles.some((userRole) => userRole === role)
}
