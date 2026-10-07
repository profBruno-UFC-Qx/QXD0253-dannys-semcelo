import { checkDatabaseConnection } from '../repositories/health.repository.js'

export async function isDatabaseAvailable(): Promise<boolean> {
  try {
    await checkDatabaseConnection()
    return true
  } catch {
    return false
  }
}
