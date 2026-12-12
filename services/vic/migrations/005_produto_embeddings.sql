-- Embeddings dos produtos para a busca por significado (pgvector).
-- Recalculado só quando o texto do produto muda (hash). Sem dado pessoal.
-- Idempotente: pode rodar mais de uma vez.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS produto_embeddings (
  fonte         TEXT        NOT NULL,  -- adaptador do catálogo (arquivo, nuvemshop)
  produto_id    TEXT        NOT NULL,
  modelo        TEXT        NOT NULL,  -- ex.: nomic-embed-text
  hash          TEXT        NOT NULL,  -- sha256 de nome + descrição + tags
  embedding     vector      NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (fonte, produto_id, modelo)
);
