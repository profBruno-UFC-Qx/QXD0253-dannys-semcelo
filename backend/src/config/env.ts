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

const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173'
try {
  const parsedFrontendUrl = new URL(frontendUrl)
  if (parsedFrontendUrl.protocol !== 'http:' && parsedFrontendUrl.protocol !== 'https:') {
    throw new Error('Protocolo inválido')
  }
} catch {
  throw new Error('FRONTEND_URL deve ser uma URL HTTP ou HTTPS válida')
}

export const env = {
  databaseUrl,
  jwtSecret,
  port,
  frontendUrl: frontendUrl.replace(/\/$/, ''),
  resendApiKey: process.env.RESEND_API_KEY,
  emailFrom: process.env.EMAIL_FROM ?? 'Conecta Sertão <onboarding@resend.dev>',
  nodeEnv: process.env.NODE_ENV ?? 'development',
}
