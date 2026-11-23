import 'dotenv/config'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error('DATABASE_URL não foi definida')
}

const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT deve ser uma porta válida')
}

const jwtSecret = process.env.JWT_SECRET
if (!jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
  throw new Error('JWT_SECRET deve conter pelo menos 32 bytes')
}

const nodeEnv = process.env.NODE_ENV ?? 'development'
const outboxEncryptionSecret = process.env.OUTBOX_ENCRYPTION_KEY
if (nodeEnv === 'production' && !outboxEncryptionSecret) {
  throw new Error('OUTBOX_ENCRYPTION_KEY deve ser definida em produção')
}
if (outboxEncryptionSecret && Buffer.byteLength(outboxEncryptionSecret, 'utf8') < 32) {
  throw new Error('OUTBOX_ENCRYPTION_KEY deve conter pelo menos 32 bytes')
}

const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173'
let frontendOrigin: string
try {
  const parsedFrontendUrl = new URL(frontendUrl)
  if (parsedFrontendUrl.protocol !== 'http:' && parsedFrontendUrl.protocol !== 'https:') {
    throw new Error('Protocolo inválido')
  }
  if (nodeEnv === 'production' && parsedFrontendUrl.protocol !== 'https:') {
    throw new Error('HTTPS obrigatório em produção')
  }
  if (parsedFrontendUrl.username || parsedFrontendUrl.password
    || parsedFrontendUrl.pathname !== '/' || parsedFrontendUrl.search || parsedFrontendUrl.hash) {
    throw new Error('Informe apenas a origem do site')
  }
  frontendOrigin = parsedFrontendUrl.origin
} catch {
  throw new Error('FRONTEND_URL deve ser a origem HTTP do site, com HTTPS em produção')
}

export const env = {
  databaseUrl,
  jwtSecret,
  outboxEncryptionSecret,
  port,
  frontendUrl: frontendOrigin,
  resendApiKey: process.env.RESEND_API_KEY,
  emailFrom: process.env.EMAIL_FROM ?? 'Conecta Sertão <onboarding@resend.dev>',
  nodeEnv,
}
