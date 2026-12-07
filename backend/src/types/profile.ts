export const notificationCategories = [
  'ALIMENTOS',
  'SAUDE',
  'EDUCACAO',
  'VOLUNTARIADO',
  'VESTUARIO',
] as const

export type NotificationCategory = (typeof notificationCategories)[number]

export type ProfileAddress = {
  street: string
  number: string | null
  complement: string | null
  district: string
  city: string
  state: string
  zipCode: string
  reference: string | null
}

export type Profile = {
  phone: string | null
  notificationsActive: boolean
  preferences: NotificationCategory[]
  address: ProfileAddress | null
}

export type ProfileInput = Profile

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === 'string'
    && notificationCategories.some((category) => category === value)
}
