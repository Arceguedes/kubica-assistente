import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../../database/database.module.js';

export interface Semelhante {
  produtoId: string;
  similaridade: number;
}

/** Onde os vetores ficam (pgvector). Interface para os testes usarem memória. */
export abstract class GuardaEmbeddings {
  abstract hashes(fonte: string, modelo: string): Promise<Map<string, string>>;
  abstract salvar(
    fonte: string,
    modelo: string,
    itens: { produtoId: string; hash: string; vetor: number[] }[],
  ): Promise<void>;
  abstract semelhantes(
    fonte: string,
    modelo: string,
    vetor: number[],
    produtoIds: string[],
    limite: number,
  ): Promise<Semelhante[]>;
}

const comoVetor = (v: number[]) => `[${v.join(',')}]`;

@Injectable()
export class ProdutoEmbeddingsRepository extends GuardaEmbeddings {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {
    super();
  }

  async hashes(fonte: string, modelo: string): Promise<Map<string, string>> {
    const { rows } = await this.pool.query<{
      produto_id: string;
      hash: string;
    }>(
      'SELECT produto_id, hash FROM produto_embeddings WHERE fonte = $1 AND modelo = $2',
      [fonte, modelo],
    );
    return new Map(rows.map((r) => [r.produto_id, r.hash]));
  }

  async salvar(
    fonte: string,
    modelo: string,
    itens: { produtoId: string; hash: string; vetor: number[] }[],
  ): Promise<void> {
    for (const i of itens) {
      await this.pool.query(
        `INSERT INTO produto_embeddings (fonte, produto_id, modelo, hash, embedding)
         VALUES ($1, $2, $3, $4, $5::vector)
         ON CONFLICT (fonte, produto_id, modelo) DO UPDATE
           SET hash = EXCLUDED.hash, embedding = EXCLUDED.embedding,
               atualizado_em = clock_timestamp()`,
        [fonte, i.produtoId, modelo, i.hash, comoVetor(i.vetor)],
      );
    }
  }

  /** Cosseno = 1 - distância (<=>). Só entre os produtos publicados agora. */
  async semelhantes(
    fonte: string,
    modelo: string,
    vetor: number[],
    produtoIds: string[],
    limite: number,
  ): Promise<Semelhante[]> {
    const { rows } = await this.pool.query<Semelhante>(
      `SELECT produto_id AS "produtoId", 1 - (embedding <=> $3::vector) AS similaridade
         FROM produto_embeddings
        WHERE fonte = $1 AND modelo = $2 AND produto_id = ANY($4)
        ORDER BY embedding <=> $3::vector LIMIT $5`,
      [fonte, modelo, comoVetor(vetor), produtoIds, limite],
    );
    return rows.map((r) => ({ ...r, similaridade: Number(r.similaridade) }));
  }
}
