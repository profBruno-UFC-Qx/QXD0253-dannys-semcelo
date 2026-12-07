const businessDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Fortaleza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function campaignDaysUntil(date: string, now = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const end = Date.UTC(year, month - 1, day)
  const parsed = new Date(end)
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null
  const parts = businessDateFormatter.formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value)
  const today = Date.UTC(part('year'), part('month') - 1, part('day'))
  return Math.round((end - today) / 86_400_000)
}

export function isCampaignUrgent(date: string | null, now = new Date()): boolean {
  const days = date ? campaignDaysUntil(date, now) : null
  return days !== null && days >= 0 && days <= 5
}
