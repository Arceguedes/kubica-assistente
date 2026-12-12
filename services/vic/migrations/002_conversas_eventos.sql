-- Conversas, eventos do funil e passagens para pessoa, usadas pela VIC e, depois, pela HEX.
-- Idempotente: pode rodar mais de uma vez.

CREATE TABLE IF NOT EXISTS conversas (
  id                 UUID PRIMARY KEY,
  canal              TEXT        NOT NULL DEFAULT 'api' CHECK (canal IN ('api', 'whatsapp')),
  contato            TEXT,       -- wa_id no WhatsApp; nulo no canal api. Nunca vai para log.
  agente             TEXT        NOT NULL DEFAULT 'vic',
  intencao           TEXT,
  estado             TEXT        NOT NULL DEFAULT 'bot'
                     CHECK (estado IN ('bot', 'aguardando_pessoa', 'encerrada')),
  aviso_lgpd_em      TIMESTAMPTZ,
  criado_em          TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ultima_mensagem_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS conversas_estado_idx ON conversas (estado);
CREATE INDEX IF NOT EXISTS conversas_ultima_idx ON conversas (ultima_mensagem_em);

-- vic_mensagens vira mensagens (com a coluna agente), compartilhada entre agentes.
DO $$
BEGIN
  IF to_regclass('public.vic_mensagens') IS NOT NULL AND to_regclass('public.mensagens') IS NULL THEN
    ALTER TABLE vic_mensagens RENAME TO mensagens;
    ALTER INDEX IF EXISTS vic_mensagens_conversa_idx RENAME TO mensagens_conversa_idx;
    ALTER SEQUENCE IF EXISTS vic_mensagens_id_seq RENAME TO mensagens_id_seq;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS mensagens (
  id          BIGSERIAL PRIMARY KEY,
  conversa_id UUID        NOT NULL,
  papel       TEXT        NOT NULL CHECK (papel IN ('user', 'assistant')),
  texto       TEXT        NOT NULL,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS mensagens_conversa_idx ON mensagens (conversa_id, criado_em, id);
ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS agente TEXT NOT NULL DEFAULT 'vic';

-- Conversas antigas (só existiam em vic_mensagens) ganham a linha em conversas.
-- Elas já tiveram a 1ª resposta, então o aviso de LGPD conta como dado.
INSERT INTO conversas (id, criado_em, ultima_mensagem_em, aviso_lgpd_em)
SELECT conversa_id, min(criado_em), max(criado_em), min(criado_em)
  FROM mensagens
 GROUP BY conversa_id
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mensagens_conversa_fk') THEN
    ALTER TABLE mensagens ADD CONSTRAINT mensagens_conversa_fk
      FOREIGN KEY (conversa_id) REFERENCES conversas (id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS eventos (
  id          BIGSERIAL PRIMARY KEY,
  conversa_id UUID        NOT NULL REFERENCES conversas (id) ON DELETE CASCADE,
  agente      TEXT        NOT NULL DEFAULT 'vic',
  tipo        TEXT        NOT NULL,
  dados       JSONB       NOT NULL DEFAULT '{}'::jsonb,
  duracao_ms  INTEGER,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS eventos_tipo_criado_idx ON eventos (tipo, criado_em);
CREATE INDEX IF NOT EXISTS eventos_conversa_idx ON eventos (conversa_id);

CREATE TABLE IF NOT EXISTS passagens_pessoa (
  id           BIGSERIAL PRIMARY KEY,
  conversa_id  UUID        NOT NULL REFERENCES conversas (id) ON DELETE CASCADE,
  agente       TEXT        NOT NULL DEFAULT 'vic',
  motivo       TEXT        NOT NULL,
  fatos        JSONB       NOT NULL DEFAULT '{}'::jsonb,
  resumo       TEXT,
  avisado_em   TIMESTAMPTZ,
  resolvido_em TIMESTAMPTZ,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS passagens_abertas_idx ON passagens_pessoa (conversa_id) WHERE resolvido_em IS NULL;
