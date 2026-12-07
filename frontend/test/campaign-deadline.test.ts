import { describe, expect, it } from 'vitest'
import { campaignDaysUntil, isCampaignUrgent } from '../src/utils/campaign-deadline'

describe('campaign deadlines', () => {
  const today = new Date('2026-10-28T15:00:00.000Z')

  it('counts civil days and identifies urgent active deadlines', () => {
    expect(campaignDaysUntil('2026-10-28', today)).toBe(0)
    expect(campaignDaysUntil('2026-11-02', today)).toBe(5)
    expect(isCampaignUrgent('2026-11-02', today)).toBe(true)
    expect(isCampaignUrgent('2026-11-03', today)).toBe(false)
    expect(isCampaignUrgent('2026-10-27', today)).toBe(false)
  })

  it('rejects invalid dates and campaigns without a deadline', () => {
    expect(campaignDaysUntil('2026-02-30', today)).toBeNull()
    expect(campaignDaysUntil('unknown', today)).toBeNull()
    expect(isCampaignUrgent(null, today)).toBe(false)
  })

  it('uses the Fortaleza civil date across UTC midnight', () => {
    expect(campaignDaysUntil('2026-10-28', new Date('2026-10-29T02:30:00.000Z'))).toBe(0)
    expect(campaignDaysUntil('2026-10-29', new Date('2026-10-29T02:30:00.000Z'))).toBe(1)
    expect(campaignDaysUntil('2026-10-28', new Date('2026-10-29T03:30:00.000Z'))).toBe(-1)
    expect(isCampaignUrgent('2026-11-03', new Date('2026-10-29T02:30:00.000Z'))).toBe(false)
  })
})
