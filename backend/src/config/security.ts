export const accessTokenLifetimeSeconds = 15 * 60
export const trustedProxyHops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1)
if (!Number.isInteger(trustedProxyHops) || trustedProxyHops < 0 || trustedProxyHops > 3) {
  throw new Error('TRUSTED_PROXY_HOPS deve ser um inteiro entre 0 e 3')
}
export const jsonBodyLimit = '16kb'
