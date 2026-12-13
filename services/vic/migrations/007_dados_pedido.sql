-- Dados do pedido que a cliente manda numa mensagem só (registrar_dados_pedido):
-- nome, e-mail e endereço com CEP, ou retirada. Um registro por conversa;
-- some com a conversa (limpeza de 90 dias, ON DELETE CASCADE).
-- Idempotente: pode rodar mais de uma vez.
CREATE TABLE IF NOT EXISTS dados_pedido (
  conversa_id   UUID PRIMARY KEY REFERENCES conversas (id) ON DELETE CASCADE,
  dados         JSONB       NOT NULL DEFAULT '{}'::jsonb,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- O pedido guarda para onde vai (endereço) ou se é retirada.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS entrega  JSONB;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS retirada BOOLEAN NOT NULL DEFAULT false;
