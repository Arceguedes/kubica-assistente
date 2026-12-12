import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';

export type EstadoPagamento =
  'aguardando' | 'pago' | 'confirmado' | 'falha_confirmacao';

export interface Pagamento {
  id: string;
  pedidoId: string;
  provedor: string;
  referencia: string;
  url: string;
  estado: EstadoPagamento;
  valorCentavos: number;
}

const COLUNAS = `id, pedido_id AS "pedidoId", provedor, referencia, url, estado,
  valor_centavos AS "valorCentavos"`;

@Injectable()
export class PagamentosRepository {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async doPedido(pedidoId: string): Promise<Pagamento | undefined> {
    const { rows } = await this.pool.query<Pagamento>(
      `SELECT ${COLUNAS} FROM pagamentos WHERE pedido_id = $1`,
      [pedidoId],
    );
    return rows[0];
  }

  async obter(id: string): Promise<Pagamento | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const { rows } = await this.pool.query<Pagamento>(
      `SELECT ${COLUNAS} FROM pagamentos WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Grava o link; se outro pedido igual chegou antes, devolve o que ficou. */
  async criar(p: Pagamento): Promise<Pagamento> {
    await this.pool.query(
      `INSERT INTO pagamentos (id, pedido_id, provedor, referencia, url, estado, valor_centavos)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (pedido_id) DO NOTHING`,
      [
        p.id,
        p.pedidoId,
        p.provedor,
        p.referencia,
        p.url,
        p.estado,
        p.valorCentavos,
      ],
    );
    return (await this.doPedido(p.pedidoId)) ?? p;
  }

  /** aguardando → pago. Devolve false se já estava pago (aviso repetido). */
  async marcarPago(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE pagamentos SET estado = 'pago', pago_em = clock_timestamp()
        WHERE id = $1 AND estado = 'aguardando'`,
      [id],
    );
    return (rowCount ?? 0) > 0;
  }

  async marcarConfirmacao(id: string, ok: boolean): Promise<void> {
    await this.pool.query(
      `UPDATE pagamentos SET estado = $2,
              confirmado_em = CASE WHEN $2 = 'confirmado' THEN clock_timestamp() END
        WHERE id = $1`,
      [id, ok ? 'confirmado' : 'falha_confirmacao'],
    );
  }
}
