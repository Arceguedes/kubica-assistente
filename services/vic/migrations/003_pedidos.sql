-- Pedidos montados pelo código (resumo → link → pago). Nada específico de
-- loja ou meio de pagamento. Dinheiro sempre em centavos inteiros.
-- Idempotente: pode rodar mais de uma vez.

CREATE TABLE IF NOT EXISTS pedidos (
  id                 UUID PRIMARY KEY,
  -- A conversa pode ser apagada pela limpeza de 90 dias; o pedido fica.
  conversa_id        UUID        REFERENCES conversas (id) ON DELETE SET NULL,
  agente             TEXT        NOT NULL DEFAULT 'vic',
  estado             TEXT        NOT NULL DEFAULT 'resumo'
                     CHECK (estado IN ('resumo', 'link_gerado', 'pago', 'cancelado', 'expirado')),
  uf                 TEXT        NOT NULL,
  -- Contato: só o que o pagamento exige. A limpeza de 90 dias apaga.
  contato_nome       TEXT,
  contato_sobrenome  TEXT,
  contato_email      TEXT,
  subtotal_centavos  INTEGER     NOT NULL CHECK (subtotal_centavos >= 0),
  frete_centavos     INTEGER     NOT NULL DEFAULT 0 CHECK (frete_centavos >= 0),
  frete_a_combinar   BOOLEAN     NOT NULL DEFAULT false,
  total_centavos     INTEGER     NOT NULL CHECK (total_centavos >= 0),
  criado_em          TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  atualizado_em      TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS pedidos_conversa_idx ON pedidos (conversa_id, criado_em);
CREATE INDEX IF NOT EXISTS pedidos_estado_idx ON pedidos (estado);

CREATE TABLE IF NOT EXISTS pedido_itens (
  id                  BIGSERIAL PRIMARY KEY,
  pedido_id           UUID    NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
  ref_produto         TEXT    NOT NULL,
  ref_variacao        TEXT    NOT NULL,
  nome                TEXT    NOT NULL,
  variacao            TEXT    NOT NULL DEFAULT '',
  quantidade          INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unit_centavos INTEGER NOT NULL CHECK (preco_unit_centavos >= 0)
);
CREATE INDEX IF NOT EXISTS pedido_itens_pedido_idx ON pedido_itens (pedido_id);
