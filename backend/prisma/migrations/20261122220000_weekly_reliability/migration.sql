ALTER TABLE email_outbox ADD COLUMN lease_token UUID, ADD COLUMN lease_until TIMESTAMP(3);
CREATE INDEX doacao_doador_id_idx ON doacao(doador_id);
CREATE INDEX agendamento_status_criado_em_idx ON agendamento(status, criado_em);
