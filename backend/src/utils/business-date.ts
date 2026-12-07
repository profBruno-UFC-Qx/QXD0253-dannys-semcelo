const businessDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const businessDateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export const SHIFT_CUTOFF_HOUR = {
  MANHA: 12,
  TARDE: 17,
} as const

/** Returns midnight UTC for the current civil date in the business timezone. */
export function getBusinessDate(now = new Date()): Date {
  const dateParts = businessDateFormatter.formatToParts(now)
  const datePart = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((part) => part.type === type)?.value
  const year = Number(datePart('year'))
  const month = Number(datePart('month'))
  const day = Number(datePart('day'))

  return new Date(Date.UTC(year, month - 1, day))
}

/** Returns civil date and local clock hour/minute in Fortaleza timezone. */
export function getBusinessDateTime(now = new Date()): {
  date: Date
  isoDate: string
  hour: number
  minute: number
} {
  const parts = businessDateTimeFormatter.formatToParts(now)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '00'
  const year = Number(get('year'))
  const month = Number(get('month'))
  const day = Number(get('day'))
  const hour = Number(get('hour')) % 24
  const minute = Number(get('minute'))
  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  return {
    date: new Date(Date.UTC(year, month - 1, day)),
    isoDate,
    hour,
    minute,
  }
}

/**
 * Checks whether a collection date and optional shift have already passed
 * relative to Fortaleza local time (Manhã ends at 12:00, Tarde ends at 17:00).
 */
export function isCollectionPeriodPast(
  collectionDate: string,
  shift: 'MANHA' | 'TARDE' | null | undefined,
  now = new Date(),
): boolean {
  const current = getBusinessDateTime(now)
  if (collectionDate < current.isoDate) return true
  if (collectionDate > current.isoDate) return false
  if (shift === 'MANHA') return current.hour >= SHIFT_CUTOFF_HOUR.MANHA
  if (shift === 'TARDE') return current.hour >= SHIFT_CUTOFF_HOUR.TARDE
  return current.hour >= SHIFT_CUTOFF_HOUR.TARDE
}
