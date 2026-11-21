-- Previously COLETADO also finalized donations and credited inventory.
-- Preserve those receipts without crediting stock a second time.
UPDATE agendamento AS a
SET status = 'CONCLUIDO'
FROM doacao AS d
WHERE a.doacao_id = d.id AND a.status = 'COLETADO' AND d.status = 'EFETIVADA';
