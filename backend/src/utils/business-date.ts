const businessDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Returns midnight UTC for the current civil date in the business timezone. */
export function getBusinessDate(now = new Date()): Date {
  const dateParts = businessDateFormatter.formatToParts(now)
  const datePart = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((part) => part.type === type)?.value
  const year = Number(datePart('year'))
  const month = Number(datePart('month'))
  const day = Number(datePart('day'))

  return new Date(Date.UTC(year, month - 1, day))
}
