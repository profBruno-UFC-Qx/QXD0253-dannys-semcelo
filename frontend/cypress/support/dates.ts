export function formatFortalezaDate(daysOffset = 0, reference: Date = new Date()): string {
  const civilToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(reference)
  const base = new Date(`${civilToday}T12:00:00Z`)
  base.setUTCDate(base.getUTCDate() + daysOffset)
  return base.toISOString().slice(0, 10)
}
