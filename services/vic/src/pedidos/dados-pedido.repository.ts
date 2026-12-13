import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';
import type { DadosPedido } from './dados-pedido.js';

/** Dados do pedido por conversa (some com a conversa na limpeza de 90 dias). */
@Injectable()
export class DadosPedidoRepository {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async obter(conversaId: string): Promise<DadosPedido> {
    const { rows } = await this.pool.query<{ dados: DadosPedido }>(
      'SELECT dados FROM dados_pedido WHERE conversa_id = $1',
      [conversaId],
    );
    return rows[0]?.dados ?? {};
  }

  async salvar(conversaId: string, dados: DadosPedido): Promise<void> {
    await this.pool.query(
      `INSERT INTO dados_pedido (conversa_id, dados) VALUES ($1, $2)
       ON CONFLICT (conversa_id)
       DO UPDATE SET dados = EXCLUDED.dados, atualizado_em = clock_timestamp()`,
      [conversaId, JSON.stringify(dados)],
    );
  }
}
