ALTER TABLE email_outbox ADD COLUMN account_id UUID;
CREATE INDEX email_outbox_account_kind_sent_idx ON email_outbox(account_id, kind, sent_at);
