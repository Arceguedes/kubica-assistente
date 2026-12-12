-- Pagamentos de pedidos, sem nada específico do meio de pagamento além do
-- nome do provedor e da referência dele. Não guarda dados pessoais.
-- Idempotente: pode rodar mais de uma vez.

CREATE TABLE IF NOT EXISTS pagamentos (
  id             UUID PRIMARY KEY,
  pedido_id      UUID        NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
  provedor       TEXT        NOT NULL,
  referencia     TEXT        NOT NULL,
  url            TEXT        NOT NULL,
  estado         TEXT        NOT NULL DEFAULT 'aguardando'
                 CHECK (estado IN ('aguardando', 'pago', 'confirmado', 'falha_confirmacao')),
  valor_centavos INTEGER     NOT NULL CHECK (valor_centavos >= 0),
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  pago_em        TIMESTAMPTZ,
  confirmado_em  TIMESTAMPTZ
);
-- Um link por pedido: gerar de novo devolve o mesmo.
CREATE UNIQUE INDEX IF NOT EXISTS pagamentos_pedido_uidx ON pagamentos (pedido_id);
