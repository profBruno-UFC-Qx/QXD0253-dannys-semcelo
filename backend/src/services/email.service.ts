import { env } from '../config/env.js'
import { open } from 'node:fs/promises'

type EmailMessage = {
  to: string
  subject: string
  text: string
  html: string
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

export async function sendTransactionalEmail(message: EmailMessage): Promise<void> {
  if (!env.resendApiKey) {
    if (env.nodeEnv === 'production') throw new Error('RESEND_API_KEY não configurada')
    const file = await open(process.env.DEV_EMAIL_FILE ?? '/tmp/conecta-sertao-emails.log', 'a', 0o600)
    try {
      await file.chmod(0o600)
      await file.writeFile(`Para: ${message.to}\nAssunto: ${message.subject}\n${message.text}\n\n`)
    } finally { await file.close() }
    console.info(JSON.stringify({ event: 'development_email_saved', subject: message.subject }))
    return
  }

  let response: Response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.emailFrom,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    })
  } catch {
    throw new Error('O provedor de e-mail não está disponível.')
  }

  if (!response.ok) throw new Error('O provedor de e-mail rejeitou a mensagem.')
}

export function sendVerificationEmail(email: string, url: string): Promise<void> {
  return sendTransactionalEmail({
    to: email,
    subject: 'Confirme seu novo e-mail — Conecta Sertão',
    text: `Recebemos uma solicitação para alterar o e-mail da sua conta. Confirme em até 30 minutos: ${url}\n\nSe você não solicitou a alteração, ignore esta mensagem.`,
    html: `<p>Recebemos uma solicitação para alterar o e-mail da sua conta Conecta Sertão.</p><p><a href="${escapeHtml(url)}">Confirmar novo e-mail</a></p><p>O link expira em 30 minutos. Se você não solicitou a alteração, ignore esta mensagem.</p>`,
  })
}

export function sendEmailChangedNotice(previousEmail: string, newEmail: string): Promise<void> {
  return sendTransactionalEmail({
    to: previousEmail,
    subject: 'O e-mail da sua conta foi alterado — Conecta Sertão',
    text: `O e-mail principal da sua conta foi alterado para ${newEmail}. Se você não fez esta alteração, redefina sua senha e entre em contato com o suporte.`,
    html: `<p>O e-mail principal da sua conta foi alterado para <strong>${escapeHtml(newEmail)}</strong>.</p><p>Se você não fez esta alteração, redefina sua senha e entre em contato com o suporte.</p>`,
  })
}

export function sendPasswordResetEmail(email: string, url: string): Promise<void> {
  return sendTransactionalEmail({
    to: email,
    subject: 'Redefina sua senha — Conecta Sertão',
    text: `Recebemos uma solicitação para redefinir a senha da sua conta. Use este link em até 30 minutos: ${url}\n\nSe você não fez a solicitação, ignore esta mensagem.`,
    html: `<p>Recebemos uma solicitação para redefinir a senha da sua conta Conecta Sertão.</p><p><a href="${escapeHtml(url)}">Redefinir senha</a></p><p>O link expira em 30 minutos. Se você não fez a solicitação, ignore esta mensagem.</p>`,
  })
}

export function sendPasswordResetNotice(email: string): Promise<void> {
  return sendTransactionalEmail({
    to: email,
    subject: 'Sua senha foi redefinida — Conecta Sertão',
    text: 'A senha da sua conta foi redefinida. Todas as sessões anteriores foram encerradas. Se você não fez essa alteração, entre em contato com o suporte.',
    html: '<p>A senha da sua conta foi redefinida. Todas as sessões anteriores foram encerradas.</p><p>Se você não fez essa alteração, entre em contato com o suporte.</p>',
  })
}

export function sendUserInviteEmail(email: string, name: string, roleLabel: string, url: string): Promise<void> {
  return sendTransactionalEmail({
    to: email,
    subject: 'Você foi convidado para o Conecta Sertão',
    text: `Olá, ${name}!\n\nUma conta com perfil de ${roleLabel} foi criada para você no Conecta Sertão. Defina sua senha de acesso em até 24 horas usando este link: ${url}\n\nSe você não esperava este convite, ignore esta mensagem.`,
    html: `<p>Olá, <strong>${escapeHtml(name)}</strong>!</p><p>Uma conta com perfil de <strong>${escapeHtml(roleLabel)}</strong> foi criada para você no Conecta Sertão.</p><p><a href="${escapeHtml(url)}">Ativar conta e definir senha</a></p><p>O link expira em 24 horas. Se você não esperava este convite, ignore esta mensagem.</p>`,
  })
}
