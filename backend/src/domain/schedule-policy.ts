import type { OperationalScheduleStatus, ScheduleStatus } from '../types/schedule.js'

export const donorEditableStatuses: ScheduleStatus[] = ['PENDENTE', 'CONFIRMADO']
export const openScheduleStatuses: ScheduleStatus[] = ['PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO']
export const allowedNextStatuses: Record<ScheduleStatus, OperationalScheduleStatus[]> = {
  PENDENTE: ['CONFIRMADO', 'CANCELADO', 'RECUSADO'],
  CONFIRMADO: ['EM_ROTA', 'CANCELADO', 'RECUSADO'],
  EM_ROTA: ['COLETADO', 'CANCELADO', 'RECUSADO'],
  COLETADO: ['CONCLUIDO'],
  CONCLUIDO: [],
  CANCELADO: [],
  RECUSADO: [],
}
