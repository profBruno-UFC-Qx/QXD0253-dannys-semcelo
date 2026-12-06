import type { ScheduleStatus, OperationalScheduleStatus } from '../types/schedule'

export const statusLabels: Record<ScheduleStatus, string> = { PENDENTE: 'Pendente', CONFIRMADO: 'Confirmado', EM_ROTA: 'Em rota', COLETADO: 'Coletado', CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado', RECUSADO: 'Recusado' }
export const actionLabels: Record<OperationalScheduleStatus, string> = { CONFIRMADO: 'Confirmar', EM_ROTA: 'Iniciar rota', COLETADO: 'Marcar coletado', CONCLUIDO: 'Conferir recebimento', CANCELADO: 'Cancelar', RECUSADO: 'Recusar' }
export const actionIcons: Record<OperationalScheduleStatus, string> = { CONFIRMADO: 'check_circle', EM_ROTA: 'local_shipping', COLETADO: 'inventory_2', CONCLUIDO: 'fact_check', CANCELADO: 'cancel', RECUSADO: 'block' }
