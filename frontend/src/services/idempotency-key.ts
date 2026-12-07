const pendingKeys = new Map<string, string>()

export function keyForPendingOperation(operation: string, token: string, body: string): [string, string] {
  const fingerprint = JSON.stringify([operation, token, body])
  let key = pendingKeys.get(fingerprint)
  if (!key) {
    key = crypto.randomUUID()
    pendingKeys.set(fingerprint, key)
  }
  return [fingerprint, key]
}

export function completePendingOperation(fingerprint: string): void {
  pendingKeys.delete(fingerprint)
}
