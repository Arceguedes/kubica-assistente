-- Canal "demo": a página GET /demo do gateway, que imita o WhatsApp.
-- Idempotente: pode rodar mais de uma vez.
ALTER TABLE conversas DROP CONSTRAINT IF EXISTS conversas_canal_check;
ALTER TABLE conversas ADD CONSTRAINT conversas_canal_check
  CHECK (canal IN ('api', 'whatsapp', 'demo'));
