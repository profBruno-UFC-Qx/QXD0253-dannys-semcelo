export function isConcurrentDatabaseError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const record = error as Record<string, unknown>
  if (['P2034', '40P01', '40001'].includes(String(record.code))) return true
  return [record.meta, record.cause, record.driverAdapterError].some(isConcurrentDatabaseError)
}
