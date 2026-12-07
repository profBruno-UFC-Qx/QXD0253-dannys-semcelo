import type { AdminUser, AdminUserAuditEvent, AdminUserCounts, UserAuditAction } from '../types/admin-user'
import type { UserRole } from '../types/auth'

export const userRoleLabels: Record<UserRole, string> = {
  ADMINISTRADOR: 'Administrador',
  VOLUNTARIO: 'Voluntário',
  DOADOR: 'Doador',
}

export const userRoleDescriptions: Record<UserRole, string> = {
  ADMINISTRADOR: 'Acesso total: campanhas, catálogo de itens, estoque, agendamentos, usuários e auditoria.',
  VOLUNTARIO: 'Acesso operacional: visualiza e atualiza agendamentos de coleta e registra movimentações no estoque.',
  DOADOR: 'Acesso comunitário: agenda coletas vinculadas a campanhas e acompanha o próprio histórico de doações.',
}

export const rolePermissionsMatrix: Array<{
  resource: string
  donor: string
  volunteer: string
  admin: string
}> = [
  { resource: 'Mural de campanhas e página institucional', donor: 'Sim', volunteer: 'Sim', admin: 'Sim' },
  { resource: 'Agendar coletas e consultar próprio histórico', donor: 'Sim', volunteer: 'Não', admin: 'Não' },
  { resource: 'Gerenciar todos os agendamentos de coleta', donor: 'Não', volunteer: 'Sim', admin: 'Sim' },
  { resource: 'Consultar inventário e movimentar estoque', donor: 'Não', volunteer: 'Sim', admin: 'Sim' },
  { resource: 'Criar, editar e encerrar campanhas e catálogo', donor: 'Não', volunteer: 'Não', admin: 'Sim' },
  { resource: 'Gerenciar usuários, papéis, acessos e auditoria', donor: 'Não', volunteer: 'Não', admin: 'Sim' },
]

export const auditActionMeta: Record<UserAuditAction, { label: string; icon: string; tone: 'primary' | 'warning' | 'danger' | 'positive' }> = {
  CONVITE_CRIADO: { label: 'Convite criado', icon: 'person_add', tone: 'primary' },
  PAPEL_ALTERADO: { label: 'Papel alterado', icon: 'admin_panel_settings', tone: 'warning' },
  CONTA_DESATIVADA: { label: 'Conta desativada', icon: 'block', tone: 'danger' },
  CONTA_REATIVADA: { label: 'Conta reativada', icon: 'check_circle', tone: 'positive' },
  SESSOES_REVOGADAS: { label: 'Sessões revogadas', icon: 'logout', tone: 'warning' },
  REDEFINICAO_ENVIADA: { label: 'Redefinição enviada', icon: 'lock_reset', tone: 'primary' },
  DADOS_ATUALIZADOS: { label: 'Dados atualizados', icon: 'edit', tone: 'primary' },
}

export function formatUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

export function formatPhone(phone: string | null): string {
  if (!phone) return 'Não informado'
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  }
  return phone
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatActivitySummary(counts: AdminUserCounts): string {
  const parts: string[] = []
  if (counts.donations > 0) parts.push(`${counts.donations} ${counts.donations === 1 ? 'doação' : 'doações'}`)
  if (counts.inventoryMovements > 0) parts.push(`${counts.inventoryMovements} mov. estoque`)
  if (counts.campaigns > 0) parts.push(`${counts.campaigns} ${counts.campaigns === 1 ? 'campanha' : 'campanhas'}`)
  return parts.length > 0 ? parts.join(' · ') : 'Sem atividade registrada'
}

export function formatAuditDetails(event: AdminUserAuditEvent): string {
  const details = event.details
  if (event.action === 'PAPEL_ALTERADO') {
    const previous = typeof details.papelAnterior === 'string' && details.papelAnterior in userRoleLabels
      ? userRoleLabels[details.papelAnterior as UserRole]
      : String(details.papelAnterior ?? '—')
    const next = typeof details.papelNovo === 'string' && details.papelNovo in userRoleLabels
      ? userRoleLabels[details.papelNovo as UserRole]
      : String(details.papelNovo ?? '—')
    return `${previous} → ${next}`
  }
  if (event.action === 'CONVITE_CRIADO') {
    const role = typeof details.papel === 'string' && details.papel in userRoleLabels
      ? userRoleLabels[details.papel as UserRole]
      : String(details.papel ?? '—')
    return `Perfil inicial: ${role}`
  }
  if (event.action === 'CONTA_DESATIVADA') return 'Acesso bloqueado e sessões encerradas'
  if (event.action === 'CONTA_REATIVADA') return 'Acesso restabelecido'
  if (event.action === 'SESSOES_REVOGADAS') return 'Tokens ativos invalidados'
  if (event.action === 'REDEFINICAO_ENVIADA') return 'Link seguro enviado por e-mail'
  if (event.action === 'DADOS_ATUALIZADOS') return 'Nome ou telefone ajustado pelo administrador'
  return 'Operação administrativa'
}

function escapeCsvCell(value: string): string {
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[";,\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }
  return neutralized
}

export function buildUsersCsv(users: AdminUser[]): string {
  const header = ['Nome', 'E-mail', 'Telefone', 'Papel', 'Status', 'Cadastro', 'Doações', 'Mov. Estoque', 'Campanhas']
  const rows = users.map((user) => [
    user.name,
    user.email,
    user.phone ? formatPhone(user.phone) : '',
    userRoleLabels[user.role],
    user.active ? 'Ativa' : 'Desativada',
    formatShortDate(user.createdAt),
    String(user.counts.donations),
    String(user.counts.inventoryMovements),
    String(user.counts.campaigns),
  ])
  return `\uFEFF${[header, ...rows].map((row) => row.map(escapeCsvCell).join(';')).join('\r\n')}`
}
